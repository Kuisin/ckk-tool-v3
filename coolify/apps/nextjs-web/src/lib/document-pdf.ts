import "server-only";

/**
 * document-pdf.ts — 業務文書 PDF の保管キーと「発行済みか」の判定（server-only）。
 *
 * 生成 PDF は SeaweedFS に `pdfs/<種別>/<法人コード>/<文書番号>.pdf` で保管する。
 * キー生成をここに集約し、API ルート（生成・配信）と詳細ページ（PDF タブの
 * メタ表示）が同じ 1 箇所を参照する。
 *
 * **保管キーには法人コードを入れる** — 書類番号は自社法人ごとの連番なので
 * （番号設計 PR-C）、番号だけのキーでは 2 つの法人の同じ番号の PDF が同じ
 * オブジェクトを上書きし合う。取引先へ渡す**ファイル名**は番号だけのまま
 * （法人コードは社内の区別で、相手に見せるものではない）。
 *
 * **閲覧は発行後のみ** — 下書き（DRAFT）の PDF は生成も閲覧もできない
 * （`isIssued`）。API ルートは 403 を返し、UI は PDF タブ / PDF ボタンを
 * 出さない。文書ごとの「発行済み」定義は下記のとおり:
 *   見積書 QUOTE          … DRAFT 以外（ISSUED。EXPIRED は保存しない派生状態）
 *   請求書 INVOICE        … ISSUED / SENT / PAID
 *   納品書 DELIVERY_NOTE  … ISSUED / DELIVERED
 * いずれも「DRAFT でなければ発行済み」で一致するため判定は共通。
 *
 * **設計依頼書はこの `isIssued` を使えない** — 状態が承認軸と作業軸に分かれて
 * いて、DRAFT 以外でも REQUESTED / REJECTED / CANCELLED は「まだ発行前」だから。
 * 判定は components/sales/design-requests/model.ts の `isIssuedDesign`。
 */

import type { PdfFileMeta } from "@/components/ui/PdfAttachmentPanel";
import { statObject } from "@/lib/storage";
import { prisma } from "./db";
import { docRef, parseDocId } from "./doc-ref-core";
import { label } from "./messages";

/**
 * 書類の id → 保管キーの中の `<法人コード>/<文書番号>`。
 *
 * 受けるのは画面の DTO が持つ id（`CKK~QOT-2026-00001`）か参照
 * （`CKK/QOT-2026-00001`）。法人コードの無い番号だけを渡されたときは番号だけの
 * キーになる（番号設計 PR-C より前の置き場所と同じ形）— 呼び出し側は id を
 * 渡すこと。
 */
export function docStoragePath(id: string): string {
  const { companyCode, number } = parseDocId(id);
  // `<法人コード>/<番号>` = 参照（doc_ref）と同じ文字列。
  return companyCode ? docRef(companyCode, number) : number;
}

/** 生成 PDF の保管キー（種別 → 書類の id → key）。引数は id の姿で渡す。 */
export const pdfStorageKey = {
  quote: (quoteId: string) => `pdfs/quotes/${docStoragePath(quoteId)}.pdf`,
  invoice: (invoiceId: string) =>
    `pdfs/invoices/${docStoragePath(invoiceId)}.pdf`,
  deliveryNote: (deliveryNoteId: string) =>
    `pdfs/delivery-notes/${docStoragePath(deliveryNoteId)}.pdf`,
  designRequest: (requestId: string) =>
    `pdfs/design-requests/${docStoragePath(requestId)}.pdf`,
};

/** 発行済み（= PDF を閲覧してよい）か。下書きのみ不可。 */
export function isIssued(status: string): boolean {
  return status !== "DRAFT";
}

/**
 * 未発行文書への PDF アクセスを断る 403 レスポンス。
 * `docType` は呼び出し元がそのまま渡す書類名（"見積書" 等 — 呼び出し元の
 * route ハンドラは本ウェーブの対象外のため、文言はここで ja 固定にする。
 * 誰が開いても同じ文章になる、他の PDF ルートの決まり事に合わせている）。
 */
export function notIssuedResponse(docType: string): Response {
  return new Response(
    label(
      "api.documentPdf.notIssuedYet",
      "ja",
      "発行前の{docType}は PDF を閲覧できません", // i18n-ignore
      { docType },
    ),
    { status: 403 },
  );
}

/**
 * 保管済み PDF のメタ（サイズ・生成日時）。未生成なら null — その場合でも
 * 発行済みならプレビュー URL への初回アクセスで生成されるので、UI は
 * プレビュー自体は表示する。
 */
export async function storedPdfMeta(key: string): Promise<PdfFileMeta | null> {
  const stat = await statObject(key);
  if (!stat) return null;
  return { sizeBytes: stat.size, generatedAt: stat.mtime };
}

/** 保管した PDF を書類の行へ結べる書類。 */
export type StoredPdfKind = "quote" | "invoice" | "deliveryNote";

/**
 * 保管した PDF（SeaweedFS）を `files` の行にして、書類の `pdf_file_id` へ結ぶ。
 *
 * 取引先ポータルが PDF を出すのはこの列からだけ（ポータルの DB ロールは `files` と
 * 書類の行しか読めず、PDF を自分では作れない — 作るには社内の表を広く読む必要が
 * あり、それは社外向けのアプリに持たせない）。以前は PDF を保管するだけで列を
 * 埋めておらず、ポータルには PDF のボタンが一度も出なかった。
 *
 * 冪等。`updated_at` は動かさない（PDF を開いただけで「更新日」が変わるのは嘘）ので
 * 素の UPDATE で書く。失敗しても PDF の表示は止めない。
 */
export async function linkStoredPdf(
  kind: StoredPdfKind,
  docId: string,
  storageKey: string,
  sizeBytes: number,
): Promise<void> {
  try {
    const ref = docStoragePath(docId);
    const { number } = parseDocId(docId);
    const existing = await prisma.file.findFirst({
      where: { storageKey },
      select: { id: true },
    });
    const file =
      existing ??
      (await prisma.file.create({
        data: {
          storageKey,
          filename: `${number}.pdf`,
          mimeType: "application/pdf",
          sizeBytes: BigInt(sizeBytes),
        },
        select: { id: true },
      }));
    if (kind === "quote") {
      await prisma.$executeRaw`
        UPDATE app.quotes SET pdf_file_id = ${file.id}::uuid
         WHERE doc_ref = ${ref} AND pdf_file_id IS DISTINCT FROM ${file.id}::uuid`;
    } else if (kind === "invoice") {
      await prisma.$executeRaw`
        UPDATE app.invoices SET pdf_file_id = ${file.id}::uuid
         WHERE doc_ref = ${ref} AND pdf_file_id IS DISTINCT FROM ${file.id}::uuid`;
    } else {
      await prisma.$executeRaw`
        UPDATE app.delivery_notes SET pdf_file_id = ${file.id}::uuid
         WHERE doc_ref = ${ref} AND pdf_file_id IS DISTINCT FROM ${file.id}::uuid`;
    }
  } catch (e) {
    console.warn(`[document-pdf] pdf_file_id を結べなかった: ${storageKey}`, e); // i18n-ignore — サーバーログのみ
  }
}
