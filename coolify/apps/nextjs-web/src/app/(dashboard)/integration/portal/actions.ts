"use server";

/**
 * XP11 取引先ポータル管理のサーバーアクション。
 *
 * ■ 何に承認を要求するか
 *
 * 「社外の人がアクセスできるようになる」操作だけを useElevation で通す:
 *   有効化 / バックアップコードの発行 / 本人確認なしリンクの発行
 *
 * ゲートしないもの: 作成（作っただけでは何も見えない — is_active は既定 false）、
 * 表示名の編集、**無効化**、共有範囲の削除、リンクの失効、VERIFY リンクの発行。
 * アクセスを減らす操作を承認待ちにしない、というキオスクのカード一時停止と
 * 同じ判断（承認を待つあいだ社外アクセスが生きたままになるのは本末転倒）。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission, sessionUserId } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import { ensureDocumentPdf } from "@/lib/document-pdf-ensure";
import { correlationRef } from "@/lib/login-attempts";
import { portalBaseUrl } from "@/lib/mailer";
import {
  PORTAL_DOCUMENT_PERMISSION,
  PORTAL_DOCUMENT_TYPES,
} from "@/lib/portal-documents-core";
import { newLoginHint } from "@/lib/portal-guide-core";
import { sendPortalInvitation } from "@/lib/portal-invite";
import { documentLinkExpiry } from "@/lib/portal-link-terms";
import { mintPortalLink, type PortalLinkPolicy } from "@/lib/portal-links";
import { sendPortalEmailChangedMail } from "@/lib/portal-mail";
import { maskEmail } from "@/lib/portal-mail-core";
import { issuePortalBackupCodes, normalizePortalEmail } from "@/lib/portal-otp";
import { elevationAuditNote, useElevation } from "@/lib/privileged-access";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const BASE_PATH = "/integration/portal";

/**
 * 一覧とアカウント詳細（/integration/portal/[id]）の両方を作り直す。
 *
 * `revalidatePath(BASE_PATH)` だけだと**その 1 ページしか**無効化されないので、
 * 詳細を開いたまま共有範囲を失効させても画面は古いまま残る。第 2 引数の
 * "layout" でこの下の木ごと落とす。
 */
function revalidatePortal(): void {
  revalidatePath(BASE_PATH, "layout");
}

/**
 * 機能そのものが有効か（src/config/dev-features.json）。
 *
 * AppAvailabilityGuard は**クライアント表示の速路**なので、サーバー側でも見る。
 * これが無いと、main で管理者が直接アクションを叩いて「使えないポータルの
 * アカウント」を作れてしまう。
 */
function featureOff(
  tr: Awaited<ReturnType<typeof getTranslations>>,
): string | null {
  return isDevFeatureEnabled("portal")
    ? null
    : tr("settings.portalActions.featureDisabled");
}

function createSchema(tr: Awaited<ReturnType<typeof getTranslations>>) {
  return z.object({
    bpId: z.string().uuid(tr("settings.portalActions.selectABusinessPartner")),
    email: z.string().trim().email(tr("common.invalidEmailFormat")),
    displayName: z
      .string()
      .trim()
      .min(1, tr("settings.portalActions.enterDisplayName"))
      .max(120),
    bpContactId: z.string().uuid().nullable().optional(),
  });
}

export async function createPortalAccount(
  input: z.infer<ReturnType<typeof createSchema>>,
): Promise<ActionResult<{ id: string }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "CREATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = createSchema(tr).safeParse(input);
  if (!parsed.success)
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  const v = parsed.data;
  const email = normalizePortalEmail(v.email);

  try {
    const row = await prisma.portalAccount.create({
      data: {
        bpId: v.bpId,
        email,
        emailRef: correlationRef(email) ?? "",
        displayName: v.displayName,
        bpContactId: v.bpContactId ?? null,
        // 既定は**無効**。作っただけでは何も見えない。
        isActive: false,
        createdBy: await sessionUserId(),
      },
      select: { id: true },
    });
    await recordAudit({
      action: "CREATE",
      tableName: "portal_accounts",
      recordId: row.id,
      // **アドレスの生値は監査に残さない**（マスクだけ）。
      after: {
        displayName: v.displayName,
        bpId: v.bpId,
        email: maskEmail(email),
        isActive: false,
      },
    });
    revalidatePortal();
    return actionOk({ id: row.id });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.createFailed"), tr),
    );
  }
}

/** 有効化 — **承認が要る**（社外の人に継続ログインを与える操作）。 */
export async function activatePortalAccount(
  id: string,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  // useElevation は React のフックではない（サーバー側の昇格チェック。peek と
  // 対にするため use* という名前になっている — lib/privileged-access.ts 参照）。
  // 機能が無効な環境で承認を消費しないよう featureOff() の後に呼ぶ必要があり、
  // その結果 Biome には「条件付き呼び出し」に見える。
  // biome-ignore lint/correctness/useHookAtTopLevel: React フックではないため
  const gate = await useElevation("portal_admin.activate_account");
  if (!gate.ok) return actionError(gate.error);
  try {
    const row = await prisma.portalAccount.update({
      where: { id },
      data: { isActive: true, disabledAt: null, disabledReason: null },
      select: { displayName: true },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "portal_accounts",
      recordId: id,
      before: { isActive: false },
      after: {
        isActive: true,
        displayName: row.displayName,
        ...elevationAuditNote(gate, "portal_admin.activate_account"),
      },
    });
    revalidatePortal();
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.activateFailed"), tr),
    );
  }
}

/**
 * 無効化 — **承認は要らない**。アクセスを減らす操作を承認待ちにすると、
 * 待っているあいだ社外アクセスが生きたままになる。
 * 生きているセッションもここで失効させる。
 */
export async function deactivatePortalAccount(
  id: string,
  reason: string,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const actorId = await sessionUserId();
  try {
    await prisma.$transaction([
      prisma.portalAccount.update({
        where: { id },
        data: {
          isActive: false,
          disabledAt: new Date(),
          disabledReason: reason.trim() || null,
          disabledById: actorId,
        },
      }),
      // 稼働中のセッションも即座に切る（次のリクエストで判定し直すため）。
      prisma.portalSession.updateMany({
        where: { portalAccountId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await recordAudit({
      action: "UPDATE",
      tableName: "portal_accounts",
      recordId: id,
      before: { isActive: true },
      after: { isActive: false, reason: reason.trim() || null },
    });
    revalidatePortal();
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.deactivateFailed"), tr),
    );
  }
}

/** 担当者名を直す（承認は要らない — 誰がログインできるかは変わらない）。 */
export async function updatePortalAccountName(
  id: string,
  displayName: string,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const name = displayName.trim();
  if (!name || name.length > 200) {
    return actionError(tr("settings.portalActions.enterDisplayName"));
  }
  try {
    const before = await prisma.portalAccount.findUnique({
      where: { id },
      select: { displayName: true },
    });
    if (!before) return actionError(tr("common.targetRecordNotFound"));
    await prisma.portalAccount.update({
      where: { id },
      data: { displayName: name },
      select: { id: true },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "portal_accounts",
      recordId: id,
      before: { displayName: before.displayName },
      after: { displayName: name },
    });
    revalidatePortal();
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.updateFailed"), tr),
    );
  }
}

/**
 * メールアドレスを変える — **承認が要る**（portal_admin.change_email）。
 * 確認コードの届く先が変わる = アカウントを渡すのと同じなので、有効化と同じ重さ。
 *
 * 変えたら:
 *   - そのアカウントのセッションをすべて切る（古いアドレスで入った人を残さない）
 *   - 使われていない確認コードを捨てる（古いアドレスへ送ったコードで入らせない）
 *   - **古いアドレスへ「変更された」と知らせる**（乗っ取りに気づけるように。
 *     送れなくても変更は止めない — 許可リスト外の dev など）
 * アカウントに紐づく書類リンクは新しいアドレスへ確認コードを送る（宛先を
 * 固定して発行したリンクは、その固定したアドレスのまま）。
 */
export async function changePortalAccountEmail(
  id: string,
  newEmail: string,
  reason: string,
): Promise<ActionResult<{ notified: boolean }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsedEmail = z.string().trim().email().max(254).safeParse(newEmail);
  if (!parsedEmail.success) {
    return actionError(tr("settings.portalActions.invalidEmail"));
  }
  if (!reason.trim()) return actionError(tr("common.reasonRequired"));
  const email = normalizePortalEmail(parsedEmail.data);
  const current = await prisma.portalAccount.findUnique({
    where: { id },
    select: { email: true, displayName: true, locale: true },
  });
  if (!current) return actionError(tr("common.targetRecordNotFound"));
  if (current.email === email) {
    return actionError(tr("settings.portalActions.sameEmail"));
  }
  const taken = await prisma.portalAccount.findUnique({
    where: { email },
    select: { id: true },
  });
  if (taken) return actionError(tr("settings.portalActions.emailInUse"));

  // 機能が無効な環境・入力の誤りで承認を消費しないよう、確かめてから使う。
  // biome-ignore lint/correctness/useHookAtTopLevel: React フックではないため
  const gate = await useElevation("portal_admin.change_email");
  if (!gate.ok) return actionError(gate.error);
  try {
    const now = new Date();
    await prisma.$transaction([
      prisma.portalAccount.update({
        where: { id },
        // 前埋め用の値も作り直す — 古い案内（QR・メール）を持つ人に、新しい
        // アドレスを見せないため。
        data: {
          email,
          emailRef: correlationRef(email) ?? "",
          loginHint: newLoginHint(),
        },
        select: { id: true },
      }),
      prisma.portalSession.updateMany({
        where: { portalAccountId: id, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.portalLoginChallenge.deleteMany({
        where: { portalAccountId: id, consumedAt: null },
      }),
    ]);
    const notified = await sendPortalEmailChangedMail({
      to: current.email,
      newEmailMasked: maskEmail(email),
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "portal_accounts",
      recordId: id,
      // **アドレスの生値は監査に残さない**（マスクだけ）。
      before: { email: maskEmail(current.email) },
      after: {
        email: maskEmail(email),
        reason: reason.trim(),
        oldAddressNotified: notified === "SENT",
        ...elevationAuditNote(gate, "portal_admin.change_email"),
      },
    });
    revalidatePortal();
    return actionOk({ notified: notified === "SENT" });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.updateFailed"), tr),
    );
  }
}

/**
 * ご案内メールを送る（ログイン画面の URL と入り方。確認コードは載せない）。
 * 承認は要らない — 送り先は登録済みのアドレスで、送っても誰のアクセスも
 * 増えない（有効化は別の操作で、承認を通している）。
 */
export async function sendPortalInvite(
  id: string,
): Promise<ActionResult<{ to: string }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const r = await sendPortalInvitation(id);
  if (!r.ok) return actionError(tr(`portalInvite.reason.${r.reason}`));
  await recordAudit({
    action: "UPDATE",
    tableName: "portal_accounts",
    recordId: id,
    after: { invitationSentTo: maskEmail(r.to) },
  });
  return actionOk({ to: maskEmail(r.to) });
}

function grantSchema(tr: Awaited<ReturnType<typeof getTranslations>>) {
  return z.object({
    portalAccountId: z.string().uuid(),
    bpId: z.string().uuid(tr("settings.portalActions.selectABusinessPartner")),
    includeBranches: z.boolean(),
    includeAsEndUser: z.boolean(),
  });
}

/** BP スコープの共有を足す。作成そのものは承認不要（有効化が門になっている）。 */
export async function addPortalBpScope(
  input: z.infer<ReturnType<typeof grantSchema>>,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = grantSchema(tr).safeParse(input);
  if (!parsed.success)
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  const v = parsed.data;
  try {
    await prisma.portalGrant.create({
      data: {
        portalAccountId: v.portalAccountId,
        kind: "BP_SCOPE",
        bpId: v.bpId,
        includeBranches: v.includeBranches,
        includeAsEndUser: v.includeAsEndUser,
        createdBy: await sessionUserId(),
      },
    });
    await recordAudit({
      action: "CREATE",
      tableName: "portal_grants",
      recordId: v.portalAccountId,
      after: v,
    });
    revalidatePortal();
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.addGrantFailed"), tr),
    );
  }
}

/** 共有範囲を失効させる（承認不要 — アクセスを減らす操作）。 */
export async function revokePortalGrant(
  grantId: string,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  try {
    await prisma.portalGrant.updateMany({
      where: { id: grantId, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: await sessionUserId() },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "portal_grants",
      recordId: grantId,
      after: { revoked: true },
    });
    revalidatePortal();
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.revokeFailed"), tr),
    );
  }
}

/**
 * バックアップコードを発行 — **承認が要る**。
 * 平文は戻り値にしか存在しない（画面で 1 回だけ表示する）。
 */
export async function issueBackupCodes(
  accountId: string,
): Promise<ActionResult<{ codes: string[] }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  // useElevation は React のフックではない（サーバー側の昇格チェック。peek と
  // 対にするため use* という名前になっている — lib/privileged-access.ts 参照）。
  // 機能が無効な環境で承認を消費しないよう featureOff() の後に呼ぶ必要があり、
  // その結果 Biome には「条件付き呼び出し」に見える。
  // biome-ignore lint/correctness/useHookAtTopLevel: React フックではないため
  const gate = await useElevation("portal_admin.issue_backup_codes");
  if (!gate.ok) return actionError(gate.error);
  try {
    const codes = await issuePortalBackupCodes({
      accountId,
      issuedBy: gate.userId,
    });
    await recordAudit({
      action: "CREATE",
      tableName: "portal_backup_codes",
      recordId: accountId,
      // **コードそのものは絶対に監査に入れない**（枚数だけ）。
      after: {
        count: codes.length,
        ...elevationAuditNote(gate, "portal_admin.issue_backup_codes"),
      },
    });
    revalidatePortal();
    return actionOk({ codes });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalActions.issueFailed"), tr),
    );
  }
}

/**
 * 書類リンクの発行は**ポリシーごとに別の入口**にしてある。
 *
 * 理由は 2 つ:
 *  1. 要求する承認が違う。LINK_ONLY は URL の所持だけで開ける bearer 資格情報
 *     なので特権操作（ZU21 の承認）を消費する。VERIFY は受信箱の所持が
 *     第二要素になっているので素の権限で足りる。
 *  2. 1 つの関数の中で条件分岐して useElevation を呼ぶと、「どちらの経路でも
 *     承認が要る」ように読めてしまう。入口を分けると差が API に出る。
 *
 * どちらも「自分が読める書類」しか配れない（下の DOC_PERMISSION）。
 */

const linkSchema = z.object({
  resourceType: z.enum(PORTAL_DOCUMENT_TYPES),
  resourceId: z.string().trim().min(3).max(64),
  portalAccountId: z.string().uuid().nullable().optional(),
  boundEmail: z.string().trim().email().nullable().optional(),
  label: z.string().trim().max(200).nullable().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
  days: z.number().int().min(1).max(180),
});

export type PortalLinkInput = z.infer<typeof linkSchema>;

/**
 * 本人確認あり（VERIFY）のリンク。
 * 確認コードは**リンクに束縛されたアドレスへのみ**送られるので、転送されても
 * 転送先では開けない。素の portal_admin:CREATE で足りる。
 */
export async function createVerifyLink(
  input: PortalLinkInput,
): Promise<ActionResult<{ url: string; expiresAt: string }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "CREATE");
  if (!authz.ok) return actionError(authz.error);
  return mintLink(input, "VERIFY", {});
}

/**
 * 本人確認なし（LINK_ONLY）のリンク — **特権操作**。
 * URL を持っていれば誰でも開けるので、承認を消費する。
 */
export async function createLinkOnlyUrl(
  input: PortalLinkInput,
): Promise<ActionResult<{ url: string; expiresAt: string }>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  // useElevation は React のフックではない（サーバー側の昇格チェック。peek と
  // 対にするため use* という名前になっている — lib/privileged-access.ts 参照）。
  // 機能が無効な環境で承認を消費しないよう featureOff() の後に呼ぶ必要があり、
  // その結果 Biome には「条件付き呼び出し」に見える。
  // biome-ignore lint/correctness/useHookAtTopLevel: React フックではないため
  const gate = await useElevation("portal_admin.mint_link_only");
  if (!gate.ok) return actionError(gate.error);
  return mintLink(
    input,
    "LINK_ONLY",
    elevationAuditNote(gate, "portal_admin.mint_link_only"),
  );
}

/** 発行の本体（ゲートは呼び出し側が済ませている）。 */
async function mintLink(
  input: PortalLinkInput,
  policy: PortalLinkPolicy,
  note: Record<string, unknown>,
): Promise<ActionResult<{ url: string; expiresAt: string }>> {
  const tr = await getTranslations();
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success)
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  const v = parsed.data;

  // その書類自体の READ を持っていること（見えるものしか配れない）。
  const docAuthz = await checkPermission(
    DOC_PERMISSION[v.resourceType],
    "READ",
  );
  if (!docAuthz.ok) return actionError(docAuthz.error);

  const actorId = await sessionUserId();
  if (!actorId) {
    return actionError(tr("settings.portalActions.actorNotIdentified"));
  }

  // 取引先が開いたときに PDF があるように、先に作って保管しておく。ポータルは
  // 保管済みの PDF を渡すだけで、自分では作れない（lib/document-pdf.ts linkStoredPdf）。
  await ensureDocumentPdf(v.resourceType, v.resourceId);

  // 日数は発行する人が決める（上限 180 日 — linkSchema）。書類固有の上限
  // （見積書の有効期限の日の終わり）は越えさせない — portal-link-terms.ts。
  const expiresAt = await documentLinkExpiry(
    v.resourceType,
    v.resourceId,
    v.days,
  );
  if (!expiresAt) return actionError(tr("common.targetRecordNotFound"));
  if (expiresAt <= new Date()) {
    return actionError(tr("settings.portalActions.documentAlreadyExpired"));
  }

  const result = await mintPortalLink(
    {
      resourceType: v.resourceType,
      resourceId: v.resourceId,
      policy,
      portalAccountId: v.portalAccountId ?? null,
      boundEmail: v.boundEmail ?? null,
      label: v.label ?? null,
      maxUses: v.maxUses ?? null,
      expiresAt,
      createdBy: actorId,
    },
    portalBaseUrl(),
  );
  if (!result.ok) return actionError(result.error);

  await recordAudit({
    action: "CREATE",
    tableName: "portal_document_links",
    recordId: result.link.id,
    // **トークンも URL も監査に入れない**（それ自体が資格情報）。
    after: {
      resourceType: v.resourceType,
      resourceId: v.resourceId,
      policy,
      maxUses: v.maxUses ?? null,
      expiresAt: result.link.expiresAt.toISOString(),
      boundEmail: v.boundEmail ? maskEmail(v.boundEmail) : null,
      ...note,
    },
  });
  revalidatePortal();
  return actionOk({
    url: result.link.url,
    expiresAt: result.link.expiresAt.toISOString(),
  });
}

/** 書類の種別 → その書類の権限コード（見えるものしか配らせないため）。 */
const DOC_PERMISSION = PORTAL_DOCUMENT_PERMISSION;
