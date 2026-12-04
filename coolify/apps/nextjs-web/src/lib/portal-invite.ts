/**
 * portal-invite.ts — 取引先ポータルの「ご案内メール」を送る。server-only.
 *
 * 中身は案内 PDF と同じ材料（portal-guide.ts fetchPortalGuideForAccount）から
 * 作る — 印刷して渡すか、メールで送るかの違いだけにするため。文面の決まりは
 * portal-invite-core.ts。
 *
 * 安全の扱いは確認コードのメールと同じ（portal-mail.ts）:
 *   - 取引先ポータルが無効な環境では送らない
 *   - 送信先の許可リスト（PORTAL_MAIL_ALLOWLIST）に無い宛先へは送らない
 *     （dev の DB には実在の取引先が入っている）
 */

import "server-only";

import { isDevFeatureEnabled } from "./dev-features";
import type { Locale } from "./i18n";
import { isMailerConfigured, sendMail } from "./mailer";
import { label } from "./messages";
import { fetchPortalGuideForAccount } from "./portal-guide";
import type { PortalGuideScope } from "./portal-guide-core";
import { buildPortalInviteMail } from "./portal-invite-core";
import { isMailAllowlisted } from "./portal-mail-core";

export type PortalInviteResult =
  | { ok: true; to: string }
  | {
      ok: false;
      reason:
        | "notFound"
        | "inactive"
        | "portalDisabled"
        | "mailerNotConfigured"
        | "notAllowlisted"
        | "sendFailed";
    };

function scopeLines(
  scope: PortalGuideScope,
  t: (k: string, v?: Record<string, unknown>) => string,
): string[] {
  const lines: string[] = [];
  if (scope.documents) {
    lines.push(t("scope.documents"));
    if (scope.branches) lines.push(t("scope.branches"));
    if (scope.asEndUser) lines.push(t("scope.asEndUser"));
  }
  if (scope.singleDocuments > 0) {
    lines.push(t("scope.singleDocuments", { count: scope.singleDocuments }));
  }
  if (scope.forms.length > 0) {
    lines.push(
      t("scope.forms", { names: scope.forms.join(t("listSeparator")) }),
    );
  }
  return lines;
}

export async function sendPortalInvitation(
  accountId: string,
): Promise<PortalInviteResult> {
  if (!isDevFeatureEnabled("portal")) {
    return { ok: false, reason: "portalDisabled" };
  }
  const guide = await fetchPortalGuideForAccount(accountId);
  if (!guide.ok) {
    return {
      ok: false,
      reason: guide.error === "INACTIVE" ? "inactive" : "notFound",
    };
  }
  const page = guide.document.pages[0];
  if (!page) return { ok: false, reason: "notFound" };
  if (!isMailAllowlisted(page.email, process.env.PORTAL_MAIL_ALLOWLIST)) {
    return { ok: false, reason: "notAllowlisted" };
  }
  if (!isMailerConfigured()) {
    return { ok: false, reason: "mailerNotConfigured" };
  }
  const locale: Locale = guide.document.locale;
  const t = (k: string, v?: Record<string, unknown>) =>
    label(`portalInvite.mail.${k}`, locale, "", v);
  const mail = buildPortalInviteMail(
    {
      partnerName: page.partnerName,
      contactName: page.contactName,
      loginUrl: page.qrUrl,
      scopeLines: scopeLines(page.scope, t),
      salesRepName: page.salesRepName,
      salesRepEmail: page.salesRepEmail,
    },
    t,
  );
  const sent = await sendMail({
    to: page.email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    replyTo: page.salesRepEmail ?? undefined,
  });
  return sent
    ? { ok: true, to: page.email }
    : { ok: false, reason: "sendFailed" };
}
