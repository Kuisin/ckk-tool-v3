/**
 * document-mail-core.ts — 取引先へ書類を知らせるメールの件名・本文（純ロジック）。
 *
 * 4 書類（見積書・注文請書・納品書・請求書）で同じ形。文言は呼び出し側が渡す
 * `t`（`documentMail.*` を**受取先の言語**で引く — 閲覧者の言語ではない、
 * i18n-glossary §2.7）が持つ。
 *
 * **PDF は添付しない。** 本文には本人確認つきの書類リンクだけを載せる — 転送・
 * 誤送信されても、宛先の受信箱を持たない人には開けない。
 *
 * HTML 版は text と同じ内容に、任意で開封の目安の画像（1×1）を 1 枚だけ添える
 * （_specs/feature/06-document-dispatch.md §3）。画像の URL は送付ごとのランダム
 * なトークンで、書類番号もアドレスも入らない。
 */

import { escapeHtml } from "./format";

export interface DocumentMailVars {
  /** 書類の呼び名（受取先の言語）— 「請求書」など。 */
  docLabel: string;
  number: string;
  /** 宛名。会社宛なら displayName = companyName。 */
  displayName: string;
  companyName: string;
  linkUrl: string;
  /** リンクの有効期限（受取先の言語で書式済み）。 */
  linkExpires: string;
  /** 書類ごとの追記（見積書の有効期限・請求書の支払期日など。書式済みの文）。 */
  extraLines: string[];
  salesRepName: string | null;
  salesRepEmail: string | null;
}

type T = (key: string, vars?: Record<string, unknown>) => string;

export interface BuiltMail {
  subject: string;
  text: string;
  html: string;
}

export function buildDocumentMail(
  vars: DocumentMailVars,
  t: T,
  pixelUrl?: string | null,
): BuiltMail {
  const salutation =
    vars.displayName === vars.companyName
      ? t("salutationCompany", { company: vars.companyName })
      : t("salutationPerson", {
          company: vars.companyName,
          person: vars.displayName,
        });
  const body = t("body", { doc: vars.docLabel, number: vars.number });
  const linkNote = t("linkNote", { date: vars.linkExpires });
  const closing = t("closing");
  const contact = vars.salesRepName
    ? vars.salesRepEmail
      ? t("contactWithEmail", {
          name: vars.salesRepName,
          email: vars.salesRepEmail,
        })
      : t("contact", { name: vars.salesRepName })
    : null;

  const text = [
    salutation,
    "",
    body,
    "",
    // URL は 1 行で単独に置く（メーラーが自動でリンクにする）。
    vars.linkUrl,
    "",
    linkNote,
    ...vars.extraLines,
    "",
    closing,
    ...(contact ? ["", contact] : []),
  ].join("\n");

  const p = (s: string) => `<p>${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const html = [
    `<div style="font-family:'Noto Sans JP',system-ui,sans-serif;max-width:560px">`,
    p(salutation),
    p(body),
    `<p><a href="${escapeHtml(vars.linkUrl)}">${escapeHtml(vars.linkUrl)}</a></p>`,
    p(linkNote),
    ...vars.extraLines.map(p),
    p(closing),
    ...(contact ? [p(contact)] : []),
    pixelUrl
      ? `<img src="${escapeHtml(pixelUrl)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`
      : "",
    "</div>",
  ].join("\n");

  return {
    subject: t("subject", { doc: vars.docLabel, number: vars.number }),
    text,
    html,
  };
}
