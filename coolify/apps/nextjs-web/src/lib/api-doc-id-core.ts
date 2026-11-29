/**
 * api-doc-id-core.ts — 外部 API（`/api/v1`・Webhook・`/deletions`）が書類を
 * 指すときの **id** の形。純粋関数。
 *
 * ■ 書類の外部 id は 1 つだけ: `<法人コード>~<書類番号>`
 *
 *     CKK~QOT-2026-00001        見積書
 *     CKK~ORD-2026-00042-01     注文明細（請書の番号 + 枝番）
 *
 * 書類番号は「自社法人 × 会計年度」ごとの連番なので（番号設計 PR-C）、
 * 番号だけでは一意にならない。法人コードと、年度を含む番号を組にすると
 * **どこで見ても 1 つの書類に決まる**（利用者の決定 — 行の uuid は外に出さない）。
 *
 * 形は画面の URL・Server Action が使う「id の姿」（lib/doc-number.ts の
 * `docIdOf`）と同じ。区切りが `/` ではなく `~` なのは、URL のパスの 1 区切りに
 * そのまま入れられるから（`/` はパスの区切り、`%2F` は経路上で戻されることが
 * ある。`~` は URL で予約されていない文字）。DB の列（doc_ref / line_ref）と
 * 多態参照は `/` の保存形のまま — ここはその**外向きの姿**だけを作る。
 *
 * マスタ（取引先・製品・素材・拠点 …）と、番号を持たない行（締日処理・
 * 在庫行・明細の子行・工程）は従来どおり自分の主キーで、ここを通らない。
 */

import { AUDIT_KEY_SHAPES } from "./audit-record-key-core";
import {
  DOC_REF_SEP,
  DOC_URL_SEP,
  docUrlId,
  isDocNumber,
  OWN_COMPANY_CODE_FORBIDDEN,
  parseDocRef,
} from "./doc-ref-core";

export interface ApiDocIdParts {
  companyCode: string;
  number: string;
  /** 保存形の参照（DB の doc_ref / line_ref）。 */
  ref: string;
}

/**
 * 保存形の参照（`CKK/QOT-2026-00001` = doc_ref / line_ref）→ API の id
 * （`CKK~QOT-2026-00001`）。参照でない値（null・番号だけ・uuid）は null。
 */
export function apiDocId(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const p = parseDocRef(ref);
  if (!p || !validParts(p.companyCode, p.number)) return null;
  return docUrlId(p.companyCode, p.number);
}

/**
 * API の id → 部品。**`<法人コード>~<書類番号>` の形だけを受ける** —
 * uuid・番号だけ・保存形（`/`）は null。番号だけを受けると、法人をまたいで
 * 別の書類に当たり得る。
 */
export function parseApiDocId(id: string): ApiDocIdParts | null {
  let v = id.trim();
  if (v.includes("%")) {
    try {
      v = decodeURIComponent(v);
    } catch {
      return null;
    }
  }
  if (v.includes(DOC_REF_SEP)) return null;
  const i = v.lastIndexOf(DOC_URL_SEP);
  if (i <= 0 || i === v.length - 1) return null;
  const companyCode = v.slice(0, i);
  const number = v.slice(i + 1);
  if (!validParts(companyCode, number)) return null;
  return { companyCode, number, ref: `${companyCode}${DOC_REF_SEP}${number}` };
}

function validParts(companyCode: string, number: string): boolean {
  return (
    companyCode.length > 0 &&
    !OWN_COMPANY_CODE_FORBIDDEN.test(companyCode) &&
    isDocNumber(number)
  );
}

/** 法人コード付きの値（保存形・id の姿のどちらか）→ API の id。 */
function anyFormToApiId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return apiDocId(value) ?? (parseApiDocId(value) ? value.trim() : null);
}

function field(data: unknown, name: string): unknown {
  return data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, unknown>)[name]
    : undefined;
}

export interface AuditIdSource {
  tableName: string;
  recordId: string | null;
  recordKey: string | null;
  beforeData?: unknown;
  afterData?: unknown;
}

/**
 * 監査行 → その行の API の id（一覧の `id` と同じ値）。Webhook の
 * `resource.id` と `/deletions` の `id` はこれで作る。
 *
 *  - マスタ・番号を持たない行（監査の解決方法が identity / uuidOnly）…
 *    `record_key` がそのまま主キー。数字だけなら一覧と同じく数値。
 *  - 書類 … `record_key` は保存形の参照（`CKK/DOR-…`）なので id の姿へ直す。
 *    `record_key` が無い古い行は、`record_id` が法人付きならそれから、
 *    それも無ければ `before_data` / `after_data` の `docRef` / `lineRef` から。
 *  - 指示書（record_key が uuid）… `docRef` が監査の本文にあればそれ。無ければ
 *    null — 呼び出し側が DB で引く（Webhook のディスパッチャ）。
 *
 * **番号だけ・旧番号しか残っていない行は null**（法人が分からない — 黙って
 * 既定の法人を当てない）。
 */
export function apiIdFromAudit(row: AuditIdSource): string | number | null {
  const shape = AUDIT_KEY_SHAPES[row.tableName];
  if (shape === "identity" || shape === "uuidOnly") {
    const key = row.recordKey;
    if (!key) return null;
    return /^\d+$/.test(key) ? Number(key) : key;
  }
  if (shape === "docKey") {
    const fromKey =
      anyFormToApiId(row.recordKey) ?? anyFormToApiId(row.recordId);
    if (fromKey) return fromKey;
  }
  for (const data of [row.afterData, row.beforeData]) {
    const v =
      anyFormToApiId(field(data, "docRef")) ??
      anyFormToApiId(field(data, "lineRef"));
    if (v) return v;
  }
  return null;
}

/** id の姿 → 表示する書類番号（法人コードを落とす）。書類の id でなければ null。 */
export function apiDocNumber(id: string | number | null): string | null {
  if (typeof id !== "string") return null;
  return parseApiDocId(id)?.number ?? null;
}
