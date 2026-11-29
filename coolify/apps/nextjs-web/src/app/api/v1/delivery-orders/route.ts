/**
 * GET /api/v1/delivery-orders — 出荷書の一覧（keyset + 差分同期）。
 *
 * 権限は `delivery_order:READ`。行スコープは出荷元拠点 ∪ 作成者。
 *
 * ★ **この表だけはアプリ内で物理削除される**（下書きのみ・
 * `deleteDeliveryOrder`）。消えた行は差分同期からは見えないので、
 * `GET /api/v1/deletions` を併せて引くこと（`_specs/api.md` §5.3）。 *
 * 明細の `productId` の値は **`items.id`**（2026-09-20 の切り替え —
 * `_specs/api.md` §6.1）。項目名は従来のままで、`/api/v1/products` の `id` と
 * 同じ id 空間を指す。
 */

import { ownOrPlantWhere } from "@ckk/authz-core";
import { requireApiPermission } from "@/lib/api-authz";
import { iso } from "@/lib/api-dto";
import { invalidCursorResponse, parseListQuery, runList } from "@/lib/api-list";
import { instanceOf } from "@/lib/api-problem";
import { prisma } from "@/lib/db";
import {
  DOC_FIELDS_SELECT,
  docFields,
  relatedDocId,
  relatedLineId,
} from "../doc-fields";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const gate = await requireApiPermission(request, "delivery_order", "READ");
  if (!gate.ok) return gate.response;

  const query = parseListQuery(request);
  if (query.badCursor) return invalidCursorResponse(instanceOf(request));

  return runList({
    baseWhere: ownOrPlantWhere(gate.access, gate.ctx.userId, {
      ownColumn: "createdBy",
      plantColumn: "fromPlantId",
    }),
    fetch: ({ where, take, orderBy }) =>
      prisma.deliveryOrder.findMany({
        // biome-ignore lint/suspicious/noExplicitAny: 断片は authz-core / pagination が組む
        where: where as any,
        take,
        // biome-ignore lint/suspicious/noExplicitAny: 同上
        orderBy: orderBy as any,
        select: {
          ...DOC_FIELDS_SELECT,
          status: true,
          customerBpId: true,
          customerBranchBpId: true,
          workOrder: { select: { docRef: true } },
          fromPlantId: true,
          shippedAt: true,
          notes: true,
          createdAt: true,
          updatedAt: true,
          items: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              itemId: true,
              orderLine: { select: { lineRef: true } },
              lotNumber: true,
              quantity: true,
              notes: true,
            },
          },
        },
      }),
    query,
    // 決着キーは行の uuid（索引 (updated_at, id)）。番号は法人をまたいで重なる。
    tiebreak: "id",
    toCursor: (r) => ({ kind: "id", id: r.id, t: r.updatedAt.toISOString() }),
    toDto: (r) => ({
      ...docFields(r),
      status: r.status,
      customerId: r.customerBpId,
      customerBranchId: r.customerBranchBpId,
      /** 指示書の id（`CKK~WOR-…` — `/work-orders` の `id`）。 */
      workOrderId: relatedDocId(r.workOrder),
      fromPlantId: r.fromPlantId,
      shippedAt: iso(r.shippedAt),
      notes: r.notes,
      // 明細は時刻列を持たないのでヘッダの子として出す（単独の差分同期は無い）。
      items: r.items.map((i) => ({
        id: i.id,
        productId: i.itemId,
        /** 注文明細の id（`CKK~ORD-…-NN`）。 */
        orderLineId: relatedLineId(i.orderLine),
        lotNumber: i.lotNumber,
        quantity: i.quantity,
        notes: i.notes,
      })),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    }),
  });
}
