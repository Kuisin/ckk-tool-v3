/**
 * document-dispatch.ts — 書類の送付（メール・ポータル・郵送・FAX）。server-only.
 *
 * 決まりは document-dispatch-core.ts（純ロジック）、メールの文面は
 * document-mail-core.ts。ここは DB から材料を集め、書類リンクを発行して
 * 送り、送付の記録（app.document_dispatches）を付けるだけ
 * （_specs/feature/06-document-dispatch.md §2）。
 *
 * ■ 送付の記録
 * 書類 × 方法で 1 行。メールは**To の宛先すべてに送れたとき**だけ「済み」
 * （CC の失敗は済みを止めない — 結果は返して画面に出す）。再送は済みの日時を
 * 更新する。PORTAL は発行の時点で済み（onIssued）。郵送・FAX は人が付ける。
 *
 * ■ 請求書
 * 必要な方法がすべて済んだら ISSUED → SENT に進める（applyInvoiceSent）。
 * 必要な方法が 1 つも無い取引先は従来どおり人が「送付済みにする」。
 */

import "server-only";

import { recordAudit } from "./audit";
import { checkApprovalDocAccess, checkPermission } from "./authz";
import { prisma } from "./db";
import { isDevFeatureEnabled } from "./dev-features";
import {
  type DispatchStage,
  dispatchStage,
  maskIp,
} from "./dispatch-status-core";
import { docDisplayId, toDocRef } from "./doc-ref";
import { parseDocRef } from "./doc-ref-core";
import {
  type DispatchEnv,
  type DispatchMethod,
  type DispatchSetting,
  type IssueMailPolicy,
  isFullyDispatched,
  issueMailPolicy,
  legacyDispatchSetting,
  type MailRecipient,
  outstandingMethods,
  type PartyCandidate,
  resolveRecipients,
} from "./document-dispatch-core";
import { buildDocumentMail } from "./document-mail-core";
import { ensureDocumentPdf } from "./document-pdf-ensure";
import { createFormatters, localized } from "./format";
import { type Locale, normalizeLocale } from "./i18n";
import { correlationRef } from "./login-attempts";
import { isMailerConfigured, portalBaseUrl, sendMail } from "./mailer";
import { label } from "./messages";
import {
  isPortalVisibleStatus,
  PORTAL_DOCUMENT_PERMISSION,
  type PortalDocumentType,
  portalDocumentLabel,
} from "./portal-documents-core";
import { resolveDocumentLinkDefault } from "./portal-link-terms";
import { mintPortalLink, revokePortalLink } from "./portal-links";
import { isMailAllowlisted, maskEmail } from "./portal-mail-core";
import { normalizePortalEmail } from "./portal-otp";
import { mintToken } from "./token-core";
import { DEFAULT_PREFERENCES } from "./user-preferences-core";

export function dispatchEnv(): DispatchEnv {
  return {
    portalEnabled: isDevFeatureEnabled("portal"),
    mailerConfigured: isMailerConfigured(),
  };
}

// ── 書類の材料 ──────────────────────────────────────────────────────────────

const PARTY_SELECT = {
  id: true,
  parentId: true,
  name: true,
  email: true,
  documentLocale: true,
  contacts: {
    select: { name: true, email: true, isPrimary: true, isActive: true },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

interface PartyRow {
  id: string;
  parentId: string | null;
  name: unknown;
  email: string | null;
  documentLocale: string | null;
  contacts: PartyCandidate["contacts"];
}

interface DocumentFacts {
  docRef: string;
  number: string;
  status: string;
  /** 具体的な順（支店 → 取引先）。 */
  parties: PartyRow[];
  salesRep: { displayName: string; email: string | null } | null;
  validUntil: Date | null;
  dueDate: Date | null;
}

async function loadFacts(
  type: PortalDocumentType,
  docRef: string,
): Promise<DocumentFacts | null> {
  const salesRep = { select: { displayName: true, email: true } } as const;
  const base = (r: {
    status: string;
    salesRep: { displayName: string; email: string | null } | null;
  }) => ({
    docRef,
    number: parseDocRef(docRef)?.number ?? docRef,
    status: r.status,
    salesRep: r.salesRep,
  });
  switch (type) {
    case "quotes": {
      const r = await prisma.quote.findUnique({
        where: { docRef },
        select: {
          status: true,
          validUntil: true,
          salesRep,
          customerBp: { select: PARTY_SELECT },
          customerBranchBp: { select: PARTY_SELECT },
        },
      });
      if (!r) return null;
      return {
        ...base(r),
        parties: [r.customerBranchBp, r.customerBp].filter(
          (p): p is NonNullable<typeof p> => p != null,
        ),
        validUntil: r.validUntil,
        dueDate: null,
      };
    }
    case "order_acceptances": {
      const r = await prisma.orderAcceptance.findUnique({
        where: { docRef },
        select: {
          status: true,
          salesRep,
          customerBp: { select: PARTY_SELECT },
          customerBranchBp: { select: PARTY_SELECT },
        },
      });
      if (!r) return null;
      return {
        ...base(r),
        parties: [r.customerBranchBp, r.customerBp].filter(
          (p): p is NonNullable<typeof p> => p != null,
        ),
        validUntil: null,
        dueDate: null,
      };
    }
    case "delivery_notes": {
      const r = await prisma.deliveryNote.findUnique({
        where: { docRef },
        select: {
          status: true,
          salesRep,
          recipientBp: { select: PARTY_SELECT },
          recipientBranchBp: { select: PARTY_SELECT },
        },
      });
      if (!r) return null;
      return {
        ...base(r),
        parties: [r.recipientBranchBp, r.recipientBp].filter(
          (p): p is NonNullable<typeof p> => p != null,
        ),
        validUntil: null,
        dueDate: null,
      };
    }
    case "invoices": {
      const r = await prisma.invoice.findUnique({
        where: { docRef },
        select: {
          status: true,
          dueDate: true,
          salesRep,
          customerBp: { select: PARTY_SELECT },
          customerBranchBp: { select: PARTY_SELECT },
        },
      });
      if (!r) return null;
      return {
        ...base(r),
        parties: [r.customerBranchBp, r.customerBp].filter(
          (p): p is NonNullable<typeof p> => p != null,
        ),
        validUntil: null,
        dueDate: r.dueDate,
      };
    }
  }
}

/** 取引先の id を具体的な順に（支店 → その親 → 取引先 → その親）。 */
function partyChain(parties: readonly PartyRow[]): string[] {
  const out: string[] = [];
  for (const p of parties) {
    for (const id of [p.id, p.parentId]) {
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

// ── 設定 ────────────────────────────────────────────────────────────────────

function toSetting(row: {
  methods: string[];
  emailMode: string | null;
  emailTo: string[];
  emailCc: string[];
  mailOpenTracking: boolean;
}): DispatchSetting {
  return {
    methods: row.methods as DispatchMethod[],
    emailMode: row.emailMode as DispatchSetting["emailMode"],
    emailTo: row.emailTo,
    emailCc: row.emailCc,
    mailOpenTracking: row.mailOpenTracking,
    legacy: false,
  };
}

/** 取引先の連なりの中で最初に見つかった設定（無ければ従来の振る舞い）。 */
async function loadSetting(
  type: PortalDocumentType,
  chain: readonly string[],
): Promise<DispatchSetting> {
  if (chain.length === 0) return legacyDispatchSetting(type);
  const rows = await prisma.bpDocumentDispatchSetting.findMany({
    where: { resourceType: type, bpId: { in: [...chain] } },
  });
  for (const id of chain) {
    const row = rows.find((r) => r.bpId === id);
    if (row) return toSetting(row);
  }
  return legacyDispatchSetting(type);
}

async function doneMethods(
  type: PortalDocumentType,
  docRef: string,
): Promise<Map<DispatchMethod, { doneAt: Date; doneBy: string | null }>> {
  const rows = await prisma.documentDispatch.findMany({
    where: { resourceType: type, resourceId: docRef },
    select: { method: true, doneAt: true, doneBy: true },
  });
  return new Map(
    rows.map((r) => [
      r.method as DispatchMethod,
      { doneAt: r.doneAt, doneBy: r.doneBy },
    ]),
  );
}

// ── 計画（画面とサーバーが同じものを見る） ──────────────────────────────────

export interface DispatchPlan {
  type: PortalDocumentType;
  docRef: string;
  number: string;
  status: string;
  setting: DispatchSetting;
  env: DispatchEnv;
  recipients: MailRecipient[];
  /** 発行時のメール欄（注文請書は issue=false で計算）。 */
  mail: IssueMailPolicy;
  done: Map<DispatchMethod, { doneAt: Date; doneBy: string | null }>;
  outstanding: DispatchMethod[];
  /** 取引先に有効なポータルアカウントがあるか（PORTAL の警告用）。 */
  hasPortalAccount: boolean;
  locale: Locale;
}

/** 発行の無い書類（注文請書は承認で社外に出せる状態になる）。 */
function hasIssueStep(type: PortalDocumentType): boolean {
  return type !== "order_acceptances";
}

export async function planDispatch(
  type: PortalDocumentType,
  resourceId: string,
): Promise<DispatchPlan | null> {
  const docRef = await toDocRef(type, resourceId);
  if (!docRef) return null;
  const facts = await loadFacts(type, docRef);
  if (!facts) return null;
  const chain = partyChain(facts.parties);
  const locale = normalizeLocale(
    facts.parties.find((p) => p.documentLocale)?.documentLocale ?? null,
  );
  const [setting, done, accounts] = await Promise.all([
    loadSetting(type, chain),
    doneMethods(type, docRef),
    chain.length
      ? prisma.portalAccount.count({
          where: { bpId: { in: chain }, isActive: true },
        })
      : Promise.resolve(0),
  ]);
  const env = dispatchEnv();
  const recipients = resolveRecipients(
    setting,
    facts.parties.map((p) => ({
      name: localized(p.name as never, locale),
      email: p.email,
      contacts: p.contacts,
    })),
  );
  return {
    type,
    docRef,
    number: facts.number,
    status: facts.status,
    setting,
    env,
    recipients,
    mail: issueMailPolicy(
      setting,
      env,
      recipients.length > 0,
      hasIssueStep(type),
    ),
    done,
    outstanding: outstandingMethods(setting, env, new Set(done.keys())),
    hasPortalAccount: accounts > 0,
    locale,
  };
}

/**
 * 発行してよいか（メールが「発行時に必須」なのに送れないときだけ止める）。
 * 止めるときは理由のキー（`dispatch.block.*`）を返す。
 */
export async function issueBlockReason(
  type: PortalDocumentType,
  resourceId: string,
): Promise<string | null> {
  const plan = await planDispatch(type, resourceId);
  if (!plan) return null;
  return plan.mail.blockIssue
    ? `dispatch.block.${plan.mail.blocked ?? "noRecipient"}`
    : null;
}

// ── 記録 ────────────────────────────────────────────────────────────────────

/** 書類 × 方法を「済み」にする（再送・付け直しは日時を更新）。 */
export async function recordDispatch(
  type: PortalDocumentType,
  docRef: string,
  method: DispatchMethod,
  actorId: string | null,
  note?: string | null,
): Promise<void> {
  const existing = await prisma.documentDispatch.findFirst({
    where: { resourceType: type, resourceId: docRef, method },
    select: { id: true },
  });
  if (existing) {
    await prisma.documentDispatch.update({
      where: { id: existing.id },
      data: { doneAt: new Date(), doneBy: actorId, note: note ?? null },
      select: { id: true },
    });
  } else {
    await prisma.documentDispatch.create({
      data: {
        resourceType: type,
        resourceId: docRef,
        method,
        doneBy: actorId,
        note: note ?? null,
      },
      select: { id: true },
    });
  }
}

/**
 * 請求書: 必要な方法がすべて済んだら ISSUED → SENT。進めたら true。
 * 必要な方法が 1 つも無い取引先は進めない（従来どおり人が決める）。
 */
export async function applyInvoiceSent(
  docRef: string,
  number: string,
): Promise<boolean> {
  const plan = await planDispatch("invoices", docRef);
  if (!plan || plan.status !== "ISSUED") return false;
  if (!isFullyDispatched(plan.setting, plan.env, new Set(plan.done.keys()))) {
    return false;
  }
  const updated = await prisma.invoice.updateMany({
    where: { docRef, status: "ISSUED" },
    data: { status: "SENT", sentAt: new Date() },
  });
  if (updated.count === 0) return false;
  await recordAudit({
    action: "UPDATE",
    tableName: "invoices",
    recordId: number,
    before: { status: "ISSUED" },
    after: { status: "SENT", via: "dispatch" },
  });
  return true;
}

/**
 * 発行した直後に呼ぶ:
 *   - PORTAL を選んでいれば済みにする（ポータルに出た時点で済み — 利用者の決定）
 *   - メールが「発行時に必須」なら**ここで送る**。画面のチェックに任せない —
 *     一括発行や画面を通らない呼び出しでも、発行と送付が離れないように。
 *     画面（DispatchSection）はこのときメールを送らない（二重送信を避ける）。
 *   - 請求書は送付済みへ進めるかも見る
 */
export async function onIssued(
  type: PortalDocumentType,
  resourceId: string,
  actorId: string,
): Promise<DocumentMailOutcome | null> {
  const plan = await planDispatch(type, resourceId);
  if (!plan) return null;
  if (
    plan.setting.methods.includes("PORTAL") &&
    plan.env.portalEnabled &&
    isPortalVisibleStatus(type, plan.status)
  ) {
    await recordDispatch(type, plan.docRef, "PORTAL", actorId);
  }
  let mail: DocumentMailOutcome | null = null;
  if (plan.mail.locked && plan.mail.blocked == null) {
    mail = await sendDocumentMail(type, plan.docRef, actorId);
  }
  if (type === "invoices") await applyInvoiceSent(plan.docRef, plan.number);
  return mail;
}

// ── メール ──────────────────────────────────────────────────────────────────

/** 宛先ごとの結果（同じものを document_mail_deliveries にも残す）。 */
export interface MailSendResult {
  email: string;
  cc: boolean;
  ok: boolean;
  reason?: "linkFailed" | "sendFailed" | "notAllowlisted";
  linkId?: string;
}

export type DocumentMailOutcome =
  | { ok: true; results: MailSendResult[]; emailDone: boolean }
  | {
      ok: false;
      reason:
        | "notFound"
        | "notVisible"
        | "notSelected"
        | "portalDisabled"
        | "mailerNotConfigured"
        | "noRecipient";
    };

/**
 * メール 1 通の記録（送付状況・分析が読む）。宛先は生のまま残さない —
 * 表示用のマスクと、同じアドレスを束ねるための相関キー（HMAC）だけ。
 */
async function recordDelivery(
  type: PortalDocumentType,
  docRef: string,
  r: MailRecipient,
  linkId: string | null,
  openTokenHash: string | null,
  actorId: string,
  failure: "linkFailed" | "sendFailed" | "notAllowlisted" | null,
): Promise<void> {
  const email = normalizePortalEmail(r.email);
  await prisma.documentMailDelivery.create({
    data: {
      resourceType: type,
      resourceId: docRef,
      linkId,
      recipientMasked: maskEmail(email),
      recipientRef: correlationRef(email),
      isCc: r.cc,
      status: failure ? "FAILED" : "SENT",
      failureReason: failure,
      openTokenHash,
      sentBy: actorId,
    },
    select: { id: true },
  });
}

/** 本文の書類ごとの追記（見積書の有効期限・請求書の支払期日）。 */
function extraLines(
  type: PortalDocumentType,
  facts: Pick<DocumentFacts, "validUntil" | "dueDate">,
  locale: Locale,
  fmt: ReturnType<typeof createFormatters>,
): string[] {
  if (type === "quotes" && facts.validUntil) {
    return [
      label("documentMail.validUntil", locale, "", {
        date: fmt.date(facts.validUntil),
      }),
    ];
  }
  if (type === "invoices" && facts.dueDate) {
    return [
      label("documentMail.dueDate", locale, "", {
        date: fmt.date(facts.dueDate),
      }),
    ];
  }
  return [];
}

/**
 * 書類を取引先へメールで知らせる。宛先 1 つにつき、そのアドレスに束縛した
 * 書類リンク（本人確認つき）を 1 本発行して 1 通送る。送れなかった宛先の
 * リンクは取り消す（使われないリンクを残さない）。EMAIL を方法に選んで
 * いない取引先には送らない。
 */
export async function sendDocumentMail(
  type: PortalDocumentType,
  resourceId: string,
  actorId: string,
): Promise<DocumentMailOutcome> {
  const plan = await planDispatch(type, resourceId);
  if (!plan) return { ok: false, reason: "notFound" };
  if (!isPortalVisibleStatus(type, plan.status)) {
    return { ok: false, reason: "notVisible" };
  }
  if (!plan.env.portalEnabled) return { ok: false, reason: "portalDisabled" };
  if (!plan.env.mailerConfigured) {
    return { ok: false, reason: "mailerNotConfigured" };
  }
  if (!plan.setting.methods.includes("EMAIL")) {
    return { ok: false, reason: "notSelected" };
  }
  if (plan.recipients.length === 0) return { ok: false, reason: "noRecipient" };

  const facts = await loadFacts(type, plan.docRef);
  if (!facts) return { ok: false, reason: "notFound" };
  // 取引先がリンクを開いたときに PDF があるように、先に作って保管する。
  // PDF ルートは URL の形（`CKK~INV-…`）で受ける。
  await ensureDocumentPdf(type, docDisplayId(type, plan.docRef));
  const term = await resolveDocumentLinkDefault(type, plan.docRef);
  if (!term || term.expiresAt <= new Date()) {
    return { ok: false, reason: "notVisible" };
  }

  const locale = plan.locale;
  const fmt = createFormatters({ ...DEFAULT_PREFERENCES, locale });
  const t = (k: string, vars?: Record<string, unknown>) =>
    label(`documentMail.${k}`, locale, "", vars);
  const docLabel = portalDocumentLabel(type, (k) => label(k, locale));
  const results: MailSendResult[] = [];

  for (const r of plan.recipients) {
    // 送信先の許可リスト（PORTAL_MAIL_ALLOWLIST）— 確認コードのメールと同じ安全弁。
    // dev の DB には実在の取引先が入っているので、検証中に本物の顧客へ送らない。
    // 許可されていない宛先へ送っても、リンクを開くための確認コードが届かない
    // （portal-mail.ts が止める）ので、どのみち開けないリンクになる。
    if (!isMailAllowlisted(r.email, process.env.PORTAL_MAIL_ALLOWLIST)) {
      await recordDelivery(
        type,
        plan.docRef,
        r,
        null,
        null,
        actorId,
        "notAllowlisted",
      );
      results.push({
        email: r.email,
        cc: r.cc,
        ok: false,
        reason: "notAllowlisted",
      });
      continue;
    }
    const minted = await mintPortalLink(
      {
        resourceType: type,
        resourceId: plan.docRef,
        policy: "VERIFY",
        boundEmail: normalizePortalEmail(r.email),
        label: `document-mail ${plan.number}`,
        expiresAt: term.expiresAt,
        createdBy: actorId,
      },
      portalBaseUrl(),
    );
    if (!minted.ok) {
      await recordDelivery(
        type,
        plan.docRef,
        r,
        null,
        null,
        actorId,
        "linkFailed",
      );
      results.push({
        email: r.email,
        cc: r.cc,
        ok: false,
        reason: "linkFailed",
      });
      continue;
    }
    // 開封の目安（取引先ごとに止められる）。トークンは送付ごとに新しく作り、
    // DB にはハッシュだけを残す（app/(portal)/portal/m/[token]/route.ts）。
    const open = plan.setting.mailOpenTracking ? mintToken() : null;
    const mail = buildDocumentMail(
      {
        docLabel,
        number: plan.number,
        displayName: r.displayName,
        companyName: r.companyName,
        linkUrl: minted.link.url,
        linkExpires: fmt.date(minted.link.expiresAt),
        extraLines: extraLines(type, facts, locale, fmt),
        salesRepName: facts.salesRep?.displayName ?? null,
        salesRepEmail: facts.salesRep?.email ?? null,
      },
      t,
      open
        ? `${portalBaseUrl().replace(/\/$/, "")}/portal/m/${open.raw}`
        : null,
    );
    const sent = await sendMail({
      to: r.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      // 返信は担当営業へ（差出人は no-reply）。
      replyTo: facts.salesRep?.email ?? undefined,
    });
    if (!sent) {
      await revokePortalLink(minted.link.id, actorId);
      await recordDelivery(
        type,
        plan.docRef,
        r,
        minted.link.id,
        null,
        actorId,
        "sendFailed",
      );
      results.push({
        email: r.email,
        cc: r.cc,
        ok: false,
        reason: "sendFailed",
      });
      continue;
    }
    await recordDelivery(
      type,
      plan.docRef,
      r,
      minted.link.id,
      open?.hash ?? null,
      actorId,
      null,
    );
    results.push({
      email: r.email,
      cc: r.cc,
      ok: true,
      linkId: minted.link.id,
    });
    // リンクの発行を XP11 の発行と同じ形で残す（**トークンも URL も残さない**）。
    await recordAudit({
      action: "CREATE",
      tableName: "portal_document_links",
      recordId: minted.link.id,
      after: {
        resourceType: type,
        resourceId: plan.number,
        policy: "VERIFY",
        expiresAt: minted.link.expiresAt.toISOString(),
        boundEmail: maskEmail(r.email),
        source: "document-mail",
      },
    });
  }

  const toResults = results.filter((r) => !r.cc);
  const emailDone = toResults.length > 0 && toResults.every((r) => r.ok);
  if (emailDone) await recordDispatch(type, plan.docRef, "EMAIL", actorId);
  if (results.some((r) => r.ok)) {
    // 取引先へ書類を出したという事実（宛先はマスクして残す）。
    await recordAudit({
      action: "UPDATE",
      tableName: type,
      recordId: plan.number,
      after: {
        emailedTo: results.filter((r) => r.ok).map((r) => maskEmail(r.email)),
      },
    });
  }
  if (type === "invoices" && emailDone) {
    await applyInvoiceSent(plan.docRef, plan.number);
  }
  return { ok: true, results, emailDone };
}

// ── 送付状況（書類の「送付」タブ — §3） ─────────────────────────────────────

export interface DispatchTimeline {
  stage: DispatchStage;
  /** 社外アクセスの変更を承認できる人か（ボタンの出し分けだけ。判定はサーバー）。 */
  canApprove: boolean;
  /** 期限の変更・削除を申請できる人か。 */
  canRequest: boolean;
  deliveries: {
    id: string;
    recipient: string;
    cc: boolean;
    status: string;
    failureReason: string | null;
    sentAt: string;
    sentBy: string | null;
    openCount: number;
    linkId: string | null;
    linkExpiresAt: string | null;
    linkRevokedAt: string | null;
    /** 削除の申請中で止めてある。 */
    linkSuspended: boolean;
    /** 進行中の期限の変更・削除の申請（§4）。 */
    pendingChange: {
      id: string;
      kind: string;
      newExpiresAt: string | null;
      reason: string;
      requestedBy: string | null;
      requestedAt: string;
    } | null;
  }[];
  events: {
    at: string;
    action: string;
    ip: string | null;
    userAgent: string | null;
    /** どの送付・リンクの出来事か（マスクした宛先）。 */
    recipient: string | null;
  }[];
}

/** 画面に出す出来事の上限（それより古いものは分析で見る）。 */
const TIMELINE_LIMIT = 200;

export async function loadDispatchTimeline(
  type: PortalDocumentType,
  resourceId: string,
): Promise<DispatchTimeline | null> {
  const docRef = await toDocRef(type, resourceId);
  if (!docRef) return null;
  const [deliveries, logs] = await Promise.all([
    prisma.documentMailDelivery.findMany({
      where: { resourceType: type, resourceId: docRef },
      orderBy: { sentAt: "desc" },
      select: {
        id: true,
        recipientMasked: true,
        isCc: true,
        status: true,
        failureReason: true,
        sentAt: true,
        openCount: true,
        linkId: true,
        sentByUser: { select: { displayName: true } },
        link: {
          select: {
            expiresAt: true,
            revokedAt: true,
            suspendedAt: true,
            changes: {
              where: { status: "PENDING" },
              take: 1,
              select: {
                id: true,
                kind: true,
                newExpiresAt: true,
                reason: true,
                requestedAt: true,
                requestedByUser: { select: { displayName: true } },
              },
            },
          },
        },
      },
    }),
    prisma.portalAccessLog.findMany({
      where: { resourceType: type, resourceId: docRef },
      orderBy: { createdAt: "desc" },
      take: TIMELINE_LIMIT,
      select: {
        createdAt: true,
        action: true,
        ipAddress: true,
        userAgent: true,
        linkId: true,
        deliveryId: true,
        link: { select: { boundEmail: true } },
      },
    }),
  ]);
  const now = new Date();
  const sentLinks = deliveries.filter((d) => d.status === "SENT");
  const allLinksDead =
    sentLinks.length > 0 &&
    sentLinks.every(
      (d) => !d.link || d.link.revokedAt != null || d.link.expiresAt <= now,
    );
  const byDelivery = new Map(deliveries.map((d) => [d.id, d.recipientMasked]));
  const [approver, docEditor, portalAdmin] = await Promise.all([
    checkApprovalDocAccess("portal_admin"),
    checkPermission(PORTAL_DOCUMENT_PERMISSION[type], "UPDATE"),
    checkPermission("portal_admin", "UPDATE"),
  ]);
  return {
    canApprove: approver.ok,
    canRequest: docEditor.ok || portalAdmin.ok,
    stage: dispatchStage({
      deliveries,
      actions: logs.map((l) => l.action),
      allLinksDead,
    }),
    deliveries: deliveries.map((d) => ({
      id: d.id,
      recipient: d.recipientMasked,
      cc: d.isCc,
      status: d.status,
      failureReason: d.failureReason,
      sentAt: d.sentAt.toISOString(),
      sentBy: d.sentByUser?.displayName ?? null,
      openCount: d.openCount,
      linkId: d.linkId,
      linkExpiresAt: d.link?.expiresAt.toISOString() ?? null,
      linkRevokedAt: d.link?.revokedAt?.toISOString() ?? null,
      linkSuspended: d.link?.suspendedAt != null,
      pendingChange: d.link?.changes[0]
        ? {
            id: d.link.changes[0].id,
            kind: d.link.changes[0].kind,
            newExpiresAt: d.link.changes[0].newExpiresAt?.toISOString() ?? null,
            reason: d.link.changes[0].reason,
            requestedBy: d.link.changes[0].requestedByUser?.displayName ?? null,
            requestedAt: d.link.changes[0].requestedAt.toISOString(),
          }
        : null,
    })),
    events: logs.map((l) => ({
      at: l.createdAt.toISOString(),
      action: l.action,
      ip: maskIp(l.ipAddress),
      userAgent: l.userAgent?.slice(0, 120) ?? null,
      recipient:
        (l.deliveryId ? byDelivery.get(l.deliveryId) : null) ??
        (l.link?.boundEmail ? maskEmail(l.link.boundEmail) : null),
    })),
  };
}
