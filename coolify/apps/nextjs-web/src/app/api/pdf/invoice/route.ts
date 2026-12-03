/**
 * GET /api/pdf/invoice?id=<INV-…>[&download=1][&force=1] — 請求書 PDF.
 *
 * Serves the stored PDF from SeaweedFS if present; otherwise renders it via
 * Gotenberg (src/pdf-templates/invoice.html), stores it, then streams it
 * back. `download=1` forces an attachment; default is inline. `force=1` skips
 * the stored copy and regenerates. Data comes from app.invoices via Prisma
 * (id = INV-YYYYMM-NNNNN).
 *
 * 明細の由来（出荷書 / 納品書番号）は「由来」列に併記する。合計は
 * 小計 / 消費税（10%）/ 合計金額（税込）の 3 行。
 */

import { fetchInvoiceForDocument } from "@/app/(dashboard)/billing/invoices/data";
import { resolveTaxBuckets } from "@/components/billing/invoices/model";
import { requirePermissionResponse } from "@/lib/authz";
import { docNo } from "@/lib/doc-number";
import {
  isIssued,
  linkStoredPdf,
  notIssuedResponse,
  pdfStorageKey,
} from "@/lib/document-pdf";
import { documentFormatters, escapeHtml } from "@/lib/format";
import { normalizeLocale } from "@/lib/i18n";
import {
  issuerForCompanyId,
  ownCompanyLogo,
  ownCompanyStampImg,
} from "@/lib/own-companies";
import { multilineHtml, renderPdf } from "@/lib/pdf";
import {
  invoicePdfLabels,
  pdfAttnLine,
  taxBaseSuffixLocalized,
  taxRowLabelLocalized,
} from "@/lib/pdf-labels";
import { documentQrSvg } from "@/lib/pdf-qr";
import { QR_KINDS } from "@/lib/qr-payload";
import { getObject, putObject } from "@/lib/storage";
import { docKeyFromRequest } from "../../doc-key";

// Reads request query params → always rendered at request time.
export const dynamic = "force-dynamic";

const yen = (n: number) => n.toLocaleString("ja-JP");

/** Build the response headers for serving the PDF (inline vs attachment). */
function pdfHeaders(invoiceNumber: string, download: boolean): HeadersInit {
  const disp = download ? "attachment" : "inline";
  return {
    "content-type": "application/pdf",
    "content-disposition": `${disp}; filename="${docNo(invoiceNumber)}.pdf"`,
  };
}

export async function GET(request: Request): Promise<Response> {
  const denied = await requirePermissionResponse("invoice", "READ");
  if (denied) return denied;
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const download = url.searchParams.get("download") === "1";
  const force = url.searchParams.get("force") === "1";
  if (!id) {
    return new Response('Missing "id" query parameter', { status: 400 });
  }

  const key = await docKeyFromRequest("invoices", "INV", id);
  const invoice = key ? await fetchInvoiceForDocument(key) : null;
  if (!invoice) {
    return new Response(`Invoice not found: ${id}`, { status: 404 });
  }
  // 閲覧は発行後のみ（下書きの請求書は PDF を出さない）。
  if (!isIssued(invoice.status)) return notIssuedResponse("請求書"); // i18n-ignore

  // 税率ごとの区分記載。画面（InvoiceDetail）と同じ関数を通すので、PDF と画面で
  // 行の数も金額も必ず一致する。
  const taxBuckets = resolveTaxBuckets(invoice);

  // DTO の番号フィールドは id の姿（`CKK~…` — 法人まで運ぶ）。保管キーと
  // QR は id のまま（番号は法人ごとの連番で、番号だけでは別法人の書類と
  // 取り違える）。紙とファイル名に出すのは番号だけ。
  const storageKey = pdfStorageKey.invoice(invoice.invoiceNumber);

  // Serve the stored copy if it exists (SeaweedFS), else generate + store.
  // `force=1` regenerates and overwrites the stored copy.
  if (!force) {
    const cached = await getObject(storageKey);
    if (cached) {
      await linkStoredPdf(
        "invoice",
        invoice.invoiceNumber,
        storageKey,
        cached.byteLength,
      );
      return new Response(cached, {
        status: 200,
        headers: pdfHeaders(invoice.invoiceNumber, download),
      });
    }
  }

  const lang = normalizeLocale(invoice.recipientDocumentLocale);
  const dueDateStr = documentFormatters.date(invoice.dueDate);
  const labels = invoicePdfLabels(lang, dueDateStr);

  // 宛先メタ: 支店 + ご担当者。
  const metaLines = [pdfAttnLine(lang, invoice.customerBranchName)];

  // 発行元（自社法人 OC11）— 作成時に焼いたスナップショット。null はこの列が
  // できる前の請求書で、既定の法人として刷る（従来どおり）。
  const { issuer, company } = await issuerForCompanyId(
    invoice.ownCompanyId,
    lang,
  );
  // 見出しのロゴもその法人のもの（他の法人の書類に CKK のマークを刷らない）。
  const logo = await ownCompanyLogo(company, lang);

  const data = {
    lang,
    labels,
    issuer,
    brand_logo: logo.html,
    recipient: {
      name: invoice.customerName,
      meta: metaLines.map(escapeHtml).join("<br>"),
    },
    // 書類 QR（CKK:INV:<番号>）。URL は入れない。
    doc_qr: documentQrSvg(QR_KINDS.INVOICE, invoice.invoiceNumber),
    // 社印。ここに来る時点で isIssued は真だが（69 行目のガード）、
    // companyStampImg 自身にも判定を持たせている（lib/pdf-stamp.ts の
    // コメント参照）ので、ここでも明示的に渡す。
    stamp: await ownCompanyStampImg(company, isIssued(invoice.status), lang),
    doc: {
      number: docNo(invoice.invoiceNumber),
      issued_date: documentFormatters.date(
        invoice.issuedAt ?? invoice.createdAt,
      ),
      period: `${documentFormatters.date(invoice.billingPeriodFrom)} 〜 ${documentFormatters.date(invoice.billingPeriodTo)}`,
      due_date: dueDateStr,
    },
    items: invoice.items.map((it) => ({
      name: it.description,
      quantity: yen(it.quantity),
      unit_price: yen(it.unitPrice),
      amount: yen(it.amount),
      provenance: [docNo(it.deliveryOrderNumber), docNo(it.deliveryNoteNumber)]
        .filter(Boolean)
        .join(" / "),
    })),
    // 税率ごとの区分記載（適格請求書）。単一税率なら 1 行で、従来と同じ見た目。
    // 税区分マスタ以前の請求書はヘッダから 1 本合成される（resolveTaxBuckets）。
    tax_rows: taxBuckets.map((b) => ({
      label: taxRowLabelLocalized(b.taxRate, lang),
      // 対象額は混在時だけ添える（単一税率では 対象額 = 小計 で情報が増えない）。
      base_suffix:
        taxBuckets.length > 1
          ? taxBaseSuffixLocalized(yen(b.taxableBase), lang)
          : "",
      tax: yen(b.taxAmount),
    })),
    totals: {
      subtotal: yen(invoice.subtotal),
      tax: yen(invoice.taxAmount),
      grand_total: yen(invoice.totalAmount),
    },
    notes: multilineHtml(invoice.notes),
  };

  let pdf: ArrayBuffer;
  try {
    pdf = await renderPdf("invoice.html", data, { assets: logo.assets });
  } catch (err) {
    console.error("[pdf/invoice]", err);
    return new Response("PDF generation failed", { status: 502 });
  }

  // Persist to SeaweedFS for later view/download (best-effort; non-blocking on failure).
  if (!(await putObject(storageKey, pdf, "application/pdf"))) {
    console.warn(`[pdf/invoice] storage write failed for ${storageKey}`);
  } else
    await linkStoredPdf(
      "invoice",
      invoice.invoiceNumber,
      storageKey,
      pdf.byteLength,
    );

  return new Response(pdf, {
    status: 200,
    headers: pdfHeaders(invoice.invoiceNumber, download),
  });
}
