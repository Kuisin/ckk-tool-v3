/**
 * GET /api/v1/inventory/transactions — 在庫取引の一覧（不変の台帳）。
 *
 * 権限は `inventory:READ`。
 *
 * ★ **この口だけ順序キーが `created_at`。** 在庫取引は増減の唯一の記録で
 * 追記しかされない（更新も削除もされない）ので、`updated_at` を持たないのが
 * 正しい。追記専用なら `(created_at, id)` の keyset で過不足なく追える。
 * したがって `?updatedSince=` も **created_at に対して**効く。
 *
 * 行スコープは掛けられない — 在庫行への参照が
 * `(inventory_type, inventory_id)` の多態で FK が無く、拠点まで辿れない。
 * `inventory:READ` を与えるかどうかで閉じる（画面も同じ）。
 *
 * `referenceId` は書類を指すときは**書類の id**（`CKK~DOR-…` / `CKK~WOR-…` /
 * `CKK~ORD-…-NN`。`_specs/api.md` §6.3）。保存は種別ごとに形が違う
 * （出荷書・棚卸は参照 `CKK/…`、指示書・注文明細は行の uuid）ので、uuid の
 * ものはページごとに 1 回ずつ引いて直す。書類でない参照（素材入荷の uuid・
 * 移動の id など）はそのまま。
 */

import { requireApiPermission } from "@/lib/api-authz";
import { apiDocId } from "@/lib/api-doc-id-core";
import { iso, num } from "@/lib/api-dto";
import { invalidCursorResponse, parseListQuery, runList } from "@/lib/api-list";
import { instanceOf } from "@/lib/api-problem";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 参照（`CKK/…`）で保存している種別。 */
const REF_TYPES = new Set(["delivery_order", "stock_take"]);

interface RefRow {
  referenceType: string | null;
  referenceId: string | null;
}

/** uuid で保存している種別（指示書・注文明細）を書類の id へ直す表を引く。 */
async function loadReferenceIds(rows: RefRow[]): Promise<Map<string, string>> {
  const ids = (type: string) => [
    ...new Set(
      rows
        .filter((r) => r.referenceType === type && r.referenceId)
        .map((r) => r.referenceId as string),
    ),
  ];
  const uuid = (v: string[]) => v.filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const woIds = uuid(ids("work_order"));
  const lineIds = uuid(ids("order_line"));
  const [wos, lines] = await Promise.all([
    woIds.length
      ? prisma.workOrder.findMany({
          where: { id: { in: woIds } },
          select: { id: true, docRef: true },
        })
      : [],
    lineIds.length
      ? prisma.orderLine.findMany({
          where: { id: { in: lineIds } },
          select: { id: true, lineRef: true },
        })
      : [],
  ]);
  const map = new Map<string, string>();
  for (const w of wos) {
    const id = apiDocId(w.docRef);
    if (id) map.set(`work_order:${w.id}`, id);
  }
  for (const l of lines) {
    const id = apiDocId(l.lineRef);
    if (id) map.set(`order_line:${l.id}`, id);
  }
  return map;
}

/** 参照 → 応答の referenceId。書類なら書類の id、それ以外は保存値そのまま。 */
function referenceIdOf(
  r: RefRow,
  resolved: Map<string, string>,
): string | null {
  if (!r.referenceId || !r.referenceType) return r.referenceId;
  if (REF_TYPES.has(r.referenceType)) return apiDocId(r.referenceId);
  if (r.referenceType === "work_order" || r.referenceType === "order_line") {
    return resolved.get(`${r.referenceType}:${r.referenceId}`) ?? null;
  }
  return r.referenceId;
}

export async function GET(request: Request): Promise<Response> {
  const gate = await requireApiPermission(request, "inventory", "READ");
  if (!gate.ok) return gate.response;

  const query = parseListQuery(request);
  if (query.badCursor) return invalidCursorResponse(instanceOf(request));

  return runList({
    baseWhere: {},
    orderField: "createdAt",
    fetch: ({ where, take, orderBy }) =>
      prisma.inventoryTransaction.findMany({
        // biome-ignore lint/suspicious/noExplicitAny: 断片は pagination が組む
        where: where as any,
        take,
        // biome-ignore lint/suspicious/noExplicitAny: 同上
        orderBy: orderBy as any,
        select: {
          id: true,
          inventoryType: true,
          inventoryId: true,
          transactionType: true,
          quantity: true,
          referenceType: true,
          referenceId: true,
          notes: true,
          createdAt: true,
        },
      }),
    query,
    tiebreak: "id",
    loadContext: loadReferenceIds,
    toCursor: (r) => ({ kind: "id", id: r.id, t: r.createdAt.toISOString() }),
    toDto: (r, resolved) => ({
      id: r.id,
      inventoryType: r.inventoryType,
      inventoryId: r.inventoryId,
      transactionType: r.transactionType,
      quantity: num(r.quantity),
      referenceType: r.referenceType,
      /**
       * 書類を指すときは書類の id（`CKK~…`）。指す先がもう無い・番号を持たない
       * 古い参照は null（`referenceType` は残る）。
       */
      referenceId: referenceIdOf(r, resolved),
      notes: r.notes,
      createdAt: iso(r.createdAt),
    }),
  });
}
