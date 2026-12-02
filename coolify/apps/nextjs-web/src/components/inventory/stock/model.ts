/**
 * model.ts — 保管場所別在庫 (IS14) view-model types + pure ラベル定義。
 *
 * Model (app.item_inventory — 製品在庫・素材在庫を統合した鏡テーブル。
 * shared-db/prisma/schema/inventory.prisma 参照):
 *   「この拠点・この棚に何があるか」を **場所起点** で答える読み取り専用の一覧。
 *   品目 1 つを時系列で追う 在庫・所要量 (IS21) とは見る向きが逆の別アプリ
 *   — ここから IS21 への遷移リンクは作らない（design.md 冒頭の Purpose 参照）。
 *
 * Decimal 列（quantity / reservedQuantity）はサーバー境界で Number() 済み。
 * ここは pure / client-safe のみ。
 */

/** 一覧 (IS14) の1行 = item_inventory の1バケット。 */
export interface StockOverviewRow {
  /** item_inventory.id（uuid）。 */
  id: string;
  itemId: number;
  /** PRODUCT / MATERIAL。 */
  itemType: string;
  itemName: string;
  /** 表示コード（製品コード・素材コード）。移行前の未採番行は null。 */
  itemCode: string | null;
  plantId: number | null;
  /** 拠点名（未割当バケットは null）。 */
  plantName: string | null;
  storageLocationId: number | null;
  storageLocationName: string | null;
  shelfId: number | null;
  shelfCode: string | null;
  /**
   * 預け先（外注が持っている分）。null = 自社の在庫。
   * **入っている行は自社在庫ではない** — 手持ち・引当・出荷・棚卸の集計には
   * 入らない（サーバー側が `custodyBpId: null` で絞っている）。この一覧だけが
   * 両方を出し、既定では自社だけを見せる。
   */
  custodyBpId: string | null;
  custodyBpName: string | null;
  /** 所有者（顧客の預り品 — 再研磨で預かった工具）。null = 自社の物。 */
  ownerBpId: string | null;
  ownerBpName: string | null;
  /** ロット = 指示書番号（製品のみ。素材は常に null）。 */
  lotNumber: number | null;
  quantity: number;
  reservedQuantity: number;
  /** = quantity − reservedQuantity。 */
  available: number;
  unit: string;
  updatedAt: string;
}

/** 品目種別 → バッジ色（_specs/design.md §1.1 カテゴリ色に寄せる: 製品=blue, 素材=teal）。 */
export const ITEM_TYPE_COLOR: Record<string, string> = {
  PRODUCT: "blue",
  MATERIAL: "teal",
};
