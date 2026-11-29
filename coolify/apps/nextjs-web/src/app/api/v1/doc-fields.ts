/**
 * doc-fields.ts — `/api/v1` の書類 DTO が共通で持つ「番号まわり」の項目。
 *
 * 書類番号は DB が払い出す `PREFIX-FFFF-NNNNN`（例 `QOT-2026-00001`）で、
 * 連番は「自社法人 × 会計年度」ごと。**同じ番号が 2 つの法人に存在し得る**ので、
 * 書類の `id` は法人コード付きの `CKK~QOT-2026-00001`（lib/api-doc-id-core.ts）。
 * 行の uuid は外に出さない — 関係の先（`acceptanceId` など）も同じ形で指す
 * （`_specs/api.md` §6.3）。
 *
 * route.ts ではないので口にはならない（Next.js は route.ts だけを口にする）。
 */

import { apiDocId } from "@/lib/api-doc-id-core";
import { docRefCompany, docRefNumber } from "@/lib/doc-ref-core";

/** 書類の一覧クエリが必ず選ぶ列（Prisma の select に展開する）。 */
export const DOC_FIELDS_SELECT = {
  id: true,
  docRef: true,
  fiscalYear: true,
  legacyNumber: true,
} as const;

export interface DocFieldsRow {
  docRef: string;
  fiscalYear: number;
  legacyNumber: string | null;
}

/** 行 → 番号まわりの項目。 */
export function docFields(r: DocFieldsRow) {
  return {
    /** 書類の id `CKK~QOT-2026-00001`。**これ 1 つで書類が決まる**（突き合わせ・保存キー）。 */
    id: apiDocId(r.docRef),
    /** 書類番号 `PREFIX-FFFF-NNNNN`（id の後半。表示用 — 単独では一意でない）。 */
    number: docRefNumber(r.docRef),
    /** 発行した自社法人のコード（id の前半）。 */
    companyCode: docRefCompany(r.docRef),
    /** 番号に入っている会計年度（法人の年度開始月で区切る）。 */
    fiscalYear: r.fiscalYear,
    /** 旧番号 `PREFIX-YYYYMM-NNNNN`（番号設計の切り替え前に採番された書類だけ）。 */
    legacyNumber: r.legacyNumber,
  };
}

/** 関係の先の書類の id（`CKK~…`。無ければ null）。 */
export function relatedDocId(
  row: { docRef: string } | null | undefined,
): string | null {
  return row ? apiDocId(row.docRef) : null;
}

/** 関係の先の注文明細の id（`CKK~ORD-…-NN`。枝番の採番前・無しは null）。 */
export function relatedLineId(
  row: { lineRef: string | null } | null | undefined,
): string | null {
  return row ? apiDocId(row.lineRef) : null;
}
