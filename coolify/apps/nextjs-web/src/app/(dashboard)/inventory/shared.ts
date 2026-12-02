/**
 * shared.ts — 在庫台帳 (IS11/IS11) 共通のサーバーサイド取得ヘルパ。
 *
 * 取引履歴（inventory_transactions）の参照を表示用ラベルへ解決する:
 * - work_order (uuid)   → 指示書番号 #N
 * - order_line (uuid)  → 注文明細番号 ORD-FFFF-NNNNN-NN
 * - delivery_order      → 参照値そのまま（DOR-… 文字列で保存済み）
 * - その他              → 参照 id そのまま
 * Decimal はここで Number() へ変換してからクライアントへ渡す。
 */

import type { InventoryTransactionRow } from "@/components/inventory/model";
import { prisma } from "@/lib/db";
import {
  docIdOf,
  formatMovementNumber,
  orderLineNumberOf,
} from "@/lib/doc-number";
import { docRefNumber } from "@/lib/doc-ref-core";

/** 在庫行 1 件分の取引履歴（新しい順）を参照ラベル解決済みで返す。 */
export async function fetchInventoryTransactions(
  inventoryType: "PRODUCT" | "MATERIAL",
  inventoryId: string,
): Promise<InventoryTransactionRow[]> {
  const rows = await prisma.inventoryTransaction.findMany({
    where: { inventoryType, inventoryId },
    orderBy: { createdAt: "desc" },
    // 入出庫伝票（IM11）へのリンク用 — 在庫・所要量 (IS21) と同じ。
    include: { movement: { select: { docRef: true } } },
  });

  // 参照 uuid → 文書番号の一括解決（work_order / order_line のみ uuid 保存）
  const woIds = new Set<string>();
  const soIds = new Set<string>();
  for (const r of rows) {
    if (!r.referenceId) continue;
    if (r.referenceType === "work_order") woIds.add(r.referenceId);
    if (r.referenceType === "order_line") soIds.add(r.referenceId);
  }
  const [workOrders, orderLines] = await Promise.all([
    woIds.size
      ? prisma.workOrder.findMany({
          where: { id: { in: [...woIds] } },
          select: { id: true, workOrderNumber: true },
        })
      : [],
    soIds.size
      ? prisma.orderLine.findMany({
          where: { id: { in: [...soIds] } },
          select: {
            id: true,
            lineRef: true,
          },
        })
      : [],
  ]);
  const woNumber = new Map(workOrders.map((w) => [w.id, w.workOrderNumber]));
  const soNumber = new Map(
    orderLines.map((s) => [s.id, orderLineNumberOf(s) ?? s.id]),
  );

  const referenceLabel = (
    type: string | null,
    id: string | null,
  ): string | null => {
    if (!type || !id) return null;
    if (type === "work_order") {
      const n = woNumber.get(id);
      return n != null ? `#${n}` : id;
    }
    if (type === "order_line") return soNumber.get(id) ?? id;
    // delivery_order / stock_take は法人コード付きの参照（`CKK/DOR-…`）で
    // 保存している — 表示は番号。その他はそのまま。
    if (type === "delivery_order" || type === "stock_take") {
      return docRefNumber(id);
    }
    return id;
  };

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    transactionType: r.transactionType,
    quantity: Number(r.quantity),
    referenceType: r.referenceType,
    referenceLabel: referenceLabel(r.referenceType, r.referenceId),
    movementNumber: r.movement ? formatMovementNumber(r.movement) : null,
    movementHref: r.movement
      ? `/inventory/movements/${docIdOf(r.movement)}`
      : null,
    notes: r.notes,
  }));
}
