/**
 * document-dispatch-core.ts — 書類をどの方法で送るか（純ロジック・client-safe）。
 *
 * _specs/feature/06-document-dispatch.md §2 の**唯一の定義**。発行ダイアログの
 * チェックボックスの状態も、サーバーの「発行してよいか」「送付済みにしてよいか」
 * もここを通す — 画面と Server Action が別々に判定すると、画面では押せるのに
 * サーバーが拒む（またはその逆）が起きる。
 *
 * 方法は 4 つ（DB の INVOICE_METHOD — 名前は旧来のまま、全書類で使う）:
 *   EMAIL  … 本人確認つきの書類リンクをメールで送る（PDF は添付しない）
 *   PORTAL … 取引先ポータルに出す。発行した時点で済み
 *   POST / FAX … 人が送って「済み」にする
 *
 * EMAIL と PORTAL は取引先ポータルが有効な環境でしか**行えない**。行えない
 * 方法は「済み」の判定から外す（本番でポータルを開く前に、請求書が永久に
 * 送付済みにならない、を作らない）。
 */

import type { PortalDocumentType } from "./portal-documents-core";

export const DISPATCH_METHODS = ["EMAIL", "PORTAL", "POST", "FAX"] as const;
export type DispatchMethod = (typeof DISPATCH_METHODS)[number];

export const EMAIL_MODES = [
  "OPTIONAL",
  "REQUIRED",
  "REQUIRED_ON_ISSUE",
] as const;
export type EmailMode = (typeof EMAIL_MODES)[number];

export interface DispatchSetting {
  methods: DispatchMethod[];
  emailMode: EmailMode | null;
  emailTo: string[];
  emailCc: string[];
  mailOpenTracking: boolean;
  /**
   * 取引先に設定が無く、従来の振る舞いで補ったもの。見積書は従来どおり
   * 「任意メール・既定でチェック」、他の書類は方法なし（手で送付済みにする）。
   */
  legacy: boolean;
}

/** 取引先に行が無いときの既定（従来の振る舞い）。 */
export function legacyDispatchSetting(
  type: PortalDocumentType,
): DispatchSetting {
  return type === "quotes"
    ? {
        methods: ["EMAIL"],
        emailMode: "OPTIONAL",
        emailTo: [],
        emailCc: [],
        mailOpenTracking: true,
        legacy: true,
      }
    : {
        methods: [],
        emailMode: null,
        emailTo: [],
        emailCc: [],
        mailOpenTracking: true,
        legacy: true,
      };
}

/** この環境で何ができるか。 */
export interface DispatchEnv {
  portalEnabled: boolean;
  mailerConfigured: boolean;
}

export type MethodBlock = "portalDisabled" | "mailerNotConfigured";

/** その方法をこの環境で行えるか（行えなければ理由）。 */
export function methodBlock(
  method: DispatchMethod,
  env: DispatchEnv,
): MethodBlock | null {
  if (method === "EMAIL" || method === "PORTAL") {
    if (!env.portalEnabled) return "portalDisabled";
  }
  if (method === "EMAIL" && !env.mailerConfigured) {
    return "mailerNotConfigured";
  }
  return null;
}

/**
 * 「済み」にならないと書類が送付済みにならない方法。行えない方法と、任意の
 * メールは数えない。
 */
export function requiredMethods(
  setting: DispatchSetting,
  env: DispatchEnv,
): DispatchMethod[] {
  return setting.methods.filter(
    (m) =>
      methodBlock(m, env) == null &&
      (m !== "EMAIL" || setting.emailMode !== "OPTIONAL"),
  );
}

/** 必要な方法がすべて済んだか。必要な方法が 1 つも無ければ false（手で決める）。 */
export function isFullyDispatched(
  setting: DispatchSetting,
  env: DispatchEnv,
  done: ReadonlySet<DispatchMethod>,
): boolean {
  const req = requiredMethods(setting, env);
  return req.length > 0 && req.every((m) => done.has(m));
}

/** まだ済んでいない必要な方法。 */
export function outstandingMethods(
  setting: DispatchSetting,
  env: DispatchEnv,
  done: ReadonlySet<DispatchMethod>,
): DispatchMethod[] {
  return requiredMethods(setting, env).filter((m) => !done.has(m));
}

/** メールが強制されていて、この環境で行えるか。 */
export function emailForced(
  setting: DispatchSetting,
  env: DispatchEnv,
): boolean {
  return (
    setting.methods.includes("EMAIL") &&
    methodBlock("EMAIL", env) == null &&
    (setting.emailMode === "REQUIRED" ||
      setting.emailMode === "REQUIRED_ON_ISSUE")
  );
}

/**
 * 手で「送付済みにする」を使えるか（請求書）。メールが強制されているときは
 * 使えない — メールが送れたときだけ進む。
 */
export function canMarkSentManually(
  setting: DispatchSetting,
  env: DispatchEnv,
): boolean {
  return !emailForced(setting, env);
}

export type MailBlock =
  | MethodBlock
  | "noRecipient"
  | "notSelected"
  | "notIssued";

/** 発行ダイアログのメール欄の状態。 */
export interface IssueMailPolicy {
  /** メール欄を出すか（EMAIL を選んでいない取引先には出さない）。 */
  show: boolean;
  /** 既定でチェックするか。 */
  checked: boolean;
  /** 外せないか（発行時に必須）。 */
  locked: boolean;
  /** 送れない（チェックできない）理由。 */
  blocked: MailBlock | null;
  /** 発行そのものを止めるか（発行時に必須なのに送れない）。 */
  blockIssue: boolean;
}

/**
 * 発行ダイアログ（とサーバーの発行前確認）が見る、メールの扱い。
 * `recipientFound` = 宛先が決まったか（resolveRecipients の結果）。
 *
 * 注文請書には「発行」が無い（承認で社外に出せる状態になる）ので、呼び出し側は
 * `issue: false` を渡す — そのとき「発行時に必須」は「送付必須」と同じに扱う。
 */
export function issueMailPolicy(
  setting: DispatchSetting,
  env: DispatchEnv,
  recipientFound: boolean,
  issue = true,
): IssueMailPolicy {
  if (!setting.methods.includes("EMAIL") || setting.emailMode == null) {
    return {
      show: false,
      checked: false,
      locked: false,
      blocked: "notSelected",
      blockIssue: false,
    };
  }
  const env_ = methodBlock("EMAIL", env);
  // この環境で行えない — 設定は無視する（発行は止めない）。
  if (env_) {
    return {
      show: true,
      checked: false,
      locked: false,
      blocked: env_,
      blockIssue: false,
    };
  }
  const onIssue = issue && setting.emailMode === "REQUIRED_ON_ISSUE";
  if (!recipientFound) {
    return {
      show: true,
      checked: false,
      locked: false,
      blocked: "noRecipient",
      blockIssue: onIssue,
    };
  }
  if (setting.emailMode === "OPTIONAL") {
    // 従来の見積書は既定でチェック（以前の発行ダイアログと同じ）。移行した
    // 取引先は既定オフ — 移行で送られるメールを増やさない。
    return {
      show: true,
      checked: setting.legacy,
      locked: false,
      blocked: null,
      blockIssue: false,
    };
  }
  return {
    show: true,
    checked: true,
    locked: onIssue,
    blocked: null,
    blockIssue: false,
  };
}

// ── 宛先 ────────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(v: string): boolean {
  return EMAIL_RE.test(v.trim());
}

/**
 * 入力されたアドレスの並びを整える（空白を除き、重複を除く。大文字小文字は
 * 区別しない）。正しくない形のものがあれば `invalid` に返す（黙って落とさない）。
 */
export function normalizeEmailList(raw: readonly string[]): {
  emails: string[];
  invalid: string[];
} {
  const emails: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const v = r.trim();
    if (!v) continue;
    if (!isValidEmail(v)) {
      invalid.push(v);
      continue;
    }
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(v);
  }
  return { emails, invalid };
}

export interface MailRecipient {
  email: string;
  /** 宛名（担当者名、または会社名）。 */
  displayName: string;
  /** 宛名が担当者のときの会社名。 */
  companyName: string;
  /** CC として指定された宛先か（本文は同じ。リンクはアドレスごとに別）。 */
  cc: boolean;
}

export interface ContactCandidate {
  name: string;
  email: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export interface PartyCandidate {
  name: string;
  email: string | null;
  contacts: ContactCandidate[];
}

/** 担当者の規則で 1 件（支店 → 本社、主担当 → 他の担当 → 会社のアドレス）。 */
export function pickContactRecipient(
  parties: readonly PartyCandidate[],
): Omit<MailRecipient, "cc"> | null {
  for (const party of parties) {
    const active = party.contacts.filter(
      (c) => c.isActive && c.email && isValidEmail(c.email),
    );
    const contact = active.find((c) => c.isPrimary) ?? active[0];
    if (contact?.email) {
      return {
        email: contact.email.trim(),
        displayName: contact.name,
        companyName: party.name,
      };
    }
    if (party.email && isValidEmail(party.email)) {
      return {
        email: party.email.trim(),
        displayName: party.name,
        companyName: party.name,
      };
    }
  }
  return null;
}

/**
 * 宛先を決める。書類専用の宛先（To / CC）があればそれだけ。無ければ、任意の
 * ときだけ担当者の規則で 1 件。**強制のモードは推測した宛先へ送らない**。
 * 1 アドレス = 1 通（リンクはアドレスに束縛されるので、まとめて送れない）。
 */
export function resolveRecipients(
  setting: DispatchSetting,
  parties: readonly PartyCandidate[],
): MailRecipient[] {
  const company = parties[0]?.name ?? "";
  if (setting.emailTo.length > 0) {
    const to = normalizeEmailList(setting.emailTo).emails;
    const toKeys = new Set(to.map((e) => e.toLowerCase()));
    const cc = normalizeEmailList(setting.emailCc).emails.filter(
      (e) => !toKeys.has(e.toLowerCase()),
    );
    return [
      ...to.map((email) => ({
        email,
        displayName: company,
        companyName: company,
        cc: false,
      })),
      ...cc.map((email) => ({
        email,
        displayName: company,
        companyName: company,
        cc: true,
      })),
    ];
  }
  if (setting.emailMode !== "OPTIONAL") return [];
  const picked = pickContactRecipient(parties);
  return picked ? [{ ...picked, cc: false }] : [];
}

// ── 設定の検証（取引先の画面とサーバーが同じものを通す） ──────────────────────

export type DispatchSettingIssue =
  | "noMethod"
  | "modeWithoutEmail"
  | "emailWithoutMode"
  | "forcedNeedsTo"
  | "invalidEmail";

export function validateDispatchSetting(input: {
  methods: readonly string[];
  emailMode: string | null;
  emailTo: readonly string[];
  emailCc: readonly string[];
}): DispatchSettingIssue | null {
  if (input.methods.length === 0) return "noMethod";
  const hasEmail = input.methods.includes("EMAIL");
  if (hasEmail && !input.emailMode) return "emailWithoutMode";
  if (!hasEmail && input.emailMode) return "modeWithoutEmail";
  const to = normalizeEmailList(input.emailTo);
  const cc = normalizeEmailList(input.emailCc);
  if (to.invalid.length > 0 || cc.invalid.length > 0) return "invalidEmail";
  if (
    (input.emailMode === "REQUIRED" ||
      input.emailMode === "REQUIRED_ON_ISSUE") &&
    to.emails.length === 0
  ) {
    return "forcedNeedsTo";
  }
  return null;
}
