/**
 * document-pdf-ensure.ts — 社外へ出す書類の PDF を作って保管しておく。server-only.
 *
 * ポータルは保管済みの PDF を渡すだけで、自分では作れない
 * （lib/document-pdf.ts linkStoredPdf）。書類リンクを発行するとき（XP11）と、
 * 書類をメールで送るとき（lib/document-dispatch.ts）の両方がここを通す —
 * 片方だけだと、メールで送った請求書をポータルで開いても PDF が無い。
 */

import "server-only";

import type { PORTAL_DOCUMENT_TYPES } from "./portal-documents-core";

/** PDF を持つ書類の PDF ルート（社内アプリの表示と同じもの）。 */
const PDF_ROUTE: Partial<
  Record<
    (typeof PORTAL_DOCUMENT_TYPES)[number],
    () => Promise<{ GET: (request: Request) => Promise<Response> }>
  >
> = {
  quotes: () => import("@/app/api/pdf/quote/route"),
  invoices: () => import("@/app/api/pdf/invoice/route"),
  delivery_notes: () => import("@/app/api/pdf/delivery-note/route"),
};

/**
 * 書類の PDF を作って保管する（もうあれば何もしない）。
 *
 * 社内アプリの PDF ルートをそのまま呼ぶ — 作り方を 2 か所に持たないため。権限も
 * ルートの側で見る（発行する人がその書類を読めること）。**失敗してもリンクの
 * 発行は止めない**: 下書きで PDF が無い・レンダラが落ちている、のどちらでも
 * 書類の中身はポータルで読める。
 */
export async function ensureDocumentPdf(
  type: (typeof PORTAL_DOCUMENT_TYPES)[number],
  resourceId: string,
): Promise<void> {
  const load = PDF_ROUTE[type];
  if (!load) return;
  try {
    const { GET } = await load();
    const res = await GET(
      new Request(
        `http://internal/api/pdf?id=${encodeURIComponent(resourceId)}`,
      ),
    );
    if (!res.ok) {
      console.warn(`[portal] PDF を用意できなかった（${type} ${res.status}）`); // i18n-ignore — サーバーログのみ
    }
    await res.arrayBuffer().catch(() => undefined);
  } catch (e) {
    console.warn(`[portal] PDF を用意できなかった（${type}）`, e); // i18n-ignore — サーバーログのみ
  }
}
