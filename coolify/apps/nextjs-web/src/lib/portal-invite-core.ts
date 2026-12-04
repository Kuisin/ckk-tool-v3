/**
 * portal-invite-core.ts — 取引先ポータルの「ご案内メール」の件名・本文（純ロジック）。
 *
 * 案内 PDF（portal-guide）と同じ中身をメールで届ける: どこから入るか・どう
 * 入るか（このアドレスへ確認コードが届く）・何が見られるか・困ったときの連絡先。
 * **確認コードも、開くだけで入れるリンクも載せない** — ログイン画面の URL
 * （アドレスを前埋めしたもの）だけ。届いたメールを転送されても、入れるのは
 * このアドレスの持ち主だけ。
 *
 * 文言は呼び出し側の `t`（`portalInvite.mail.*` を**受取先の言語**で引く —
 * 閲覧者の言語ではない、i18n-glossary §2.7）が持つ。
 */

import { escapeHtml } from "./format";

export interface PortalInviteVars {
  partnerName: string;
  contactName: string;
  /** ログイン画面の URL（アドレス前埋め）。 */
  loginUrl: string;
  /** 見られるもの（受取先の言語で書式済みの行）。 */
  scopeLines: string[];
  salesRepName: string | null;
  salesRepEmail: string | null;
}

type T = (key: string, vars?: Record<string, unknown>) => string;

export function buildPortalInviteMail(
  v: PortalInviteVars,
  t: T,
): { subject: string; text: string; html: string } {
  const salutation = t("salutation", {
    company: v.partnerName,
    person: v.contactName,
  });
  const contact = v.salesRepName
    ? v.salesRepEmail
      ? t("contactWithEmail", { name: v.salesRepName, email: v.salesRepEmail })
      : t("contact", { name: v.salesRepName })
    : null;
  const blocks: string[][] = [
    [salutation],
    [t("intro")],
    [t("loginHeading"), v.loginUrl],
    [t("howToLogin")],
    ...(v.scopeLines.length > 0
      ? [
          [
            t("scopeHeading"),
            ...v.scopeLines.map((l) => t("bullet", { text: l })),
          ],
        ]
      : []),
    [t("security")],
    [t("closing")],
    ...(contact ? [[contact]] : []),
  ];
  const text = blocks.map((b) => b.join("\n")).join("\n\n");
  const p = (lines: string[]) =>
    `<p>${lines.map((l) => (l === v.loginUrl ? `<a href="${escapeHtml(l)}">${escapeHtml(l)}</a>` : escapeHtml(l))).join("<br>")}</p>`;
  const html = [
    `<div style="font-family:'Noto Sans JP',system-ui,sans-serif;max-width:560px">`,
    ...blocks.map(p),
    "</div>",
  ].join("\n");
  return { subject: t("subject"), text, html };
}
