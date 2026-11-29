/**
 * GET /api/v1/order-lines — 注文明細の一覧（keyset + 差分同期）。
 *
 * 権限は `order_acceptance:READ`（注文請書と同じコード — 明細は請書の行で、
 * 画面もその粒度で閉じている）。
 *
 * 行スコープは**親の注文請書の作成者**で決まる（明細に createdBy は無い）。
 * 画面（sales/order-lines/data.ts）と同じ考え方。
 *
 * `id` は `CKK~ORD-FFFF-NNNNN-NN`（`_specs/api.md` §6.3）。枝番の付く前の
 * （未確定の）明細は返さない — 外から指せる名前をまだ持たないため。
 *
 * `shipToId` / `deliveryMethod` / `assignedPlantId` は §8 で明細ごとに
 * 持つようになったフィールド（`endUserId` は元々ここにあった）。新規の
 * 追加キーなので既存の読み手には非破壊。
 *
 * `productId` の値は **`items.id`**（2026-09-20 の切り替え — `_specs/api.md` §6.1）。
 * 項目名は従来のままで、`/api/v1/products` の `id` と同じ id 空間を指す。
 *
 * `orderType` に **`REGRIND`** が増えている（2026-10-18 — `_specs/api.md` §6.2）。
 * 消した値は無いが、`default` 節の無い switch を書いた読み手は取りこぼす。
 * 再研磨の明細の `productId` は**売っている役務**（再研磨品目）で、研ぎ直す
 * 工具そのものではない — 工具は `tool_item_id` で、ここには出していない。
 */

import { ownWhere } from "@ckk/authz-core";
import { requireApiPermission } from "@/lib/api-authz";
import { apiDocId } from "@/lib/api-doc-id-core";
import { dateOnly, iso, localizedJson, num } from "@/lib/api-dto";
import { invalidCursorResponse, parseListQuery, runList } from "@/lib/api-list";
import { instanceOf } from "@/lib/api-problem";
import { prisma } from "@/lib/db";
import { docRefCompany, docRefNumber } from "@/lib/doc-ref-core";
import { relatedDocId } from "../doc-fields";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const gate = await requireApiPermission(request, "order_acceptance", "READ");
  if (!gate.ok) return gate.response;

  const query = parseListQuery(request);
  if (query.badCursor) return invalidCursorResponse(instanceOf(request));

  // 明細そのものは作成者を持たないので、親の請書のスコープを継承する。
  const parentScope = ownWhere(gate.access, gate.ctx.userId, "createdBy");
  // **番号（枝番）の付いた明細だけ**を返す。明細の id は `CKK~ORD-…-NN` で、
  // 枝番は請書の確定で初めて付く（以後不変）。確定前の明細は外から指せる名前を
  // まだ持たないので出さない — 確定した時点で updated_at が動き、差分同期に載る。
  const baseWhere = {
    lineRef: { not: null },
    ...(Object.keys(parentScope).length === 0
      ? {}
      : { acceptance: parentScope }),
  };

  return runList({
    baseWhere,
    fetch: ({ where, take, orderBy }) =>
      prisma.orderLine.findMany({
        // biome-ignore lint/suspicious/noExplicitAny: 断片は authz-core / pagination が組む
        where: where as any,
        take,
        // biome-ignore lint/suspicious/noExplicitAny: 同上
        orderBy: orderBy as any,
        select: {
          id: true,
          // 番号・参照は DB が導出する（line_number / line_ref。枝番の採番前は null）。
          lineRef: true,
          // 請書の番号・法人は関係から読む（旧い複合キーの列は読まない）。
          acceptance: { select: { docRef: true, legacyNumber: true } },
          branch: true,
          sortOrder: true,
          itemId: true,
          productText: true,
          orderType: true,
          quantity: true,
          unitPrice: true,
          amount: true,
          priceOverridden: true,
          deliveryDate: true,
          status: true,
          lotNumber: true,
          isLocked: true,
          // 配送（§8）— 明細ごと。
          shipToBpId: true,
          deliveryMethod: true,
          endUserBpId: true,
          assignedPlantId: true,
          notes: true,
          confirmedAt: true,
          cancelledAt: true,
          createdAt: true,
          updatedAt: true,
          item: { select: { name: true, code: true } },
        },
      }),
    query,
    tiebreak: "id",
    toCursor: (r) => ({ kind: "id", id: r.id, t: r.updatedAt.toISOString() }),
    toDto: (r) => ({
      /** 明細の id `CKK~ORD-FFFF-NNNNN-NN`（請書の id + 枝番）。 */
      id: apiDocId(r.lineRef),
      /** 明細の番号 `ORD-FFFF-NNNNN-NN`（id の後半。表示用）。 */
      number: r.lineRef ? docRefNumber(r.lineRef) : null,
      /** 発行した自社法人のコード（id の前半。請書と同じ）。 */
      companyCode: docRefCompany(r.acceptance.docRef),
      /** 親の注文請書の id（`CKK~ORD-…` — `/order-acceptances` の `id`）。 */
      acceptanceId: relatedDocId(r.acceptance),
      /** 旧番号 `ORD-YYYYMM-NNNNN-NN`（切り替え前に採番された明細だけ）。 */
      legacyNumber:
        r.acceptance.legacyNumber && r.branch !== null
          ? `${r.acceptance.legacyNumber}-${String(r.branch).padStart(2, "0")}`
          : null,
      branch: r.branch,
      sortOrder: r.sortOrder,
      status: r.status,
      productId: r.itemId,
      /** 製品コード PRD-YYYYMM-NNNN（採番前のレガシー品目は null）。 */
      productNumber: r.item?.code ?? null,
      productName: localizedJson(r.item?.name),
      /** 突合前の生の品名（抽出そのまま）。突合できた行では null のことが多い。 */
      productText: r.productText,
      orderType: r.orderType,
      quantity: r.quantity,
      unitPrice: num(r.unitPrice),
      amount: num(r.amount),
      priceOverridden: r.priceOverridden,
      deliveryDate: dateOnly(r.deliveryDate),
      lotNumber: r.lotNumber,
      isLocked: r.isLocked,
      shipToId: r.shipToBpId,
      deliveryMethod: r.deliveryMethod,
      endUserId: r.endUserBpId,
      assignedPlantId: r.assignedPlantId,
      notes: r.notes,
      confirmedAt: iso(r.confirmedAt),
      cancelledAt: iso(r.cancelledAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    }),
  });
}
