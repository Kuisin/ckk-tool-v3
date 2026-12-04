/**
 * master-refs.ts — マスタ削除前の「参照されているか」を 1 か所で数える。
 *
 * Prisma の省略可能な関連（`Foo?`）は既定で **ON DELETE SET NULL** なので、
 * マスタ行を消しても DB は止めない — 参照側の列が黙って null になり、注文明細の
 * 製品・指示書の素材・作業実績の場所が「不明」に化ける。RESTRICT の関連は
 * DB が P2003 で止めるが、SET NULL / CASCADE は**アプリが数えて拒否する**しかない。
 *
 * 各マスタの削除 Server Action は `countMasterReferences(kind, ids)` を呼び、
 * `total > 0` なら「参照があるため削除できません」で返す（無効化は従来どおり）。
 * どの関連を数えるかは下の `MASTER_REFERENCES` が唯一の定義で、
 * `master-refs.test.ts` が Prisma スキーマ（prisma/schema/*.prisma）から
 * SET NULL / CASCADE の関連を導き、**ここに無い関連があれば落ちる** —
 * 関連を足したときに数え忘れを構造的に防ぐ。数えないと決めた関連は理由付きで
 * `IGNORED_REFERENCES` に書く。
 */

import { type Prisma, prisma } from "@/lib/db";

/** 参照側 1 本 = (Prisma モデル名, 外部キーのフィールド名)。 */
export interface MasterReference {
  model: Prisma.ModelName;
  field: string;
}

/** 参照される側のマスタ（Prisma モデル名で識別）。 */
export type MasterTarget =
  // 製品と素材は 1 つの品目マスタ（app.items）になったので**参照先も 1 つ**。
  // 画面は 2 つ（MP11 / MM11）のままだが、「この行を誰が指しているか」という
  // 問いは 1 つしかない — 種別で分けると、製品の削除で素材側の参照を見落とす
  // 形の間違いを作れてしまう（どちらも同じ id 空間なので型では止まらない）。
  | "Item"
  | "BusinessPartner"
  | "Plant"
  | "MaterialType"
  | "StorageLocation"
  | "WorkLocation"
  | "MachineModel"
  | "ApprovalGroup";

/**
 * 削除 Server Action が渡す「何を消すか」。
 *   branch            = 支店（親を持つ取引先）。参照の集合は取引先と同じ —
 *                       支店も customerBpId / shipToBpId 等に入り得る。
 *   workLocationGroup = 作業場所グループ。配下の場所（CASCADE で一緒に消える）
 *                       の参照をまとめて数える。
 */
export type MasterKind =
  | "product"
  | "businessPartner"
  | "branch"
  | "plant"
  | "material"
  | "materialType"
  | "storageLocation"
  | "workLocation"
  | "workLocationGroup"
  | "machineModel"
  | "approvalGroup";

export const KIND_TARGET: Record<MasterKind, MasterTarget> = {
  product: "Item",
  businessPartner: "BusinessPartner",
  branch: "BusinessPartner",
  plant: "Plant",
  material: "Item",
  materialType: "MaterialType",
  storageLocation: "StorageLocation",
  workLocation: "WorkLocation",
  workLocationGroup: "WorkLocation",
  machineModel: "MachineModel",
  approvalGroup: "ApprovalGroup",
};

function ref(model: Prisma.ModelName, field: string): MasterReference {
  return { model, field };
}

/**
 * 数える関連。SET NULL（省略可能な関連の既定）と CASCADE のうち、消えると
 * 業務記録が欠ける／黙って消えるもの。RESTRICT の関連も一部含める
 * （価格表・見積明細など）— DB の P2003 より前に、同じ文言で止めるため。
 */
export const MASTER_REFERENCES: Record<
  MasterTarget,
  ReadonlyArray<MasterReference>
> = {
  // 品目（app.items）— 製品・素材の両方。いまはすべて RESTRICT なので DB も
  // 止めるが、**P2003 より先に同じ文言で止める**ために数える（利用者から見れば
  // 「参照があるので消せません」の 1 つの話）。
  Item: [
    // 販売
    ref("PriceListEntry", "itemId"),
    ref("QuoteItem", "itemId"),
    ref("OrderLine", "itemId"),
    ref("Estimate", "itemId"),
    // 再研磨の「研ぎ直す工具」（他社製品を含む製品）— 価格表の対象工具・
    // 見積書と注文明細の工具の欄。
    ref("PriceListEntry", "toolItemId"),
    ref("QuoteItem", "toolItemId"),
    ref("OrderLine", "toolItemId"),
    // 出荷
    ref("DeliveryOrderItem", "itemId"),
    ref("DeliveryNoteItem", "itemId"),
    // 生産・設計
    ref("WorkOrder", "productItemId"),
    ref("WorkOrder", "materialItemId"),
    ref("ProductProcessRoute", "itemId"),
    ref("InspectionTemplate", "itemId"),
    ref("DesignFile", "itemId"),
    // 設計図の版（RESTRICT）— ファイルの無い仕様だけの版もあるので、
    // design_files だけ数えると「参照なし」に見えて DB で止まる。
    ref("DesignVersion", "itemId"),
    ref("DesignRequest", "itemId"),
    // 購買
    ref("MaterialPurchaseOrderItem", "itemId"),
    ref("MaterialReceipt", "itemId"),
    ref("PurchaseRequestItem", "itemId"),
    // 在庫（バケットが残っている品目は消させない）
    ref("ItemInventory", "itemId"),
  ],
  BusinessPartner: [
    // 販売
    ref("Estimate", "customerBpId"),
    ref("PriceListEntry", "customerBpId"),
    ref("Quote", "customerBpId"),
    ref("Quote", "customerBranchBpId"),
    ref("OrderAcceptance", "customerBpId"),
    ref("OrderAcceptance", "customerBranchBpId"),
    // shipToBpId / endUserBpId は @deprecated（配送は明細へ移した。
    // order_line_delivery, 20261024090000）が、列と FK は Phase 2 まで残る
    // ので引き続き数える。
    ref("OrderAcceptance", "shipToBpId"),
    ref("OrderAcceptance", "endUserBpId"),
    ref("OrderLine", "endUserBpId"),
    ref("OrderLine", "shipToBpId"),
    // 出荷・請求
    ref("DeliveryOrder", "customerBpId"),
    ref("DeliveryOrder", "customerBranchBpId"),
    ref("DeliveryNote", "recipientBpId"),
    ref("DeliveryNote", "recipientBranchBpId"),
    ref("DeliveryNote", "endUserBpId"),
    ref("Invoice", "customerBpId"),
    ref("Invoice", "customerBranchBpId"),
    ref("BillingClosing", "customerBpId"),
    // 購買・製造
    ref("MaterialPurchaseOrder", "supplierBpId"),
    ref("MaterialReceipt", "supplierBpId"),
    ref("WorkOrderStep", "supplierBpId"),
    // 預け在庫（その取引先がいま持っている物）。**消させない** — SET NULL で
    // 消すと、預けバケットが拠点も持たない「自社在庫」に化ける。
    ref("ItemInventory", "custodyBpId"),
    ref("ProductProcessRoute", "customerBpId"),
    ref("ProductProcessRouteVersionStep", "supplierBpId"),
    // 設計
    ref("DesignFile", "customerBpId"),
    // SET NULL — 顧客専用の系列が黙って汎用系列へ落ちる（版番号がぶつかれば
    // 一意制約で止まる）。どちらにしても人が先に系列を整理すべき。
    ref("DesignVersion", "customerBpId"),
    ref("DesignRequest", "customerBpId"),
    // マスタ内部・ポータル
    ref("BpCustomerAttrs", "billingBpId"),
    ref("BusinessPartner", "parentId"),
    ref("PortalGrant", "bpId"),
  ],
  Plant: [
    ref("ItemInventory", "plantId"),
    ref("WorkOrderStep", "plantId"),
    ref("ProductProcessRouteVersionStep", "plantId"),
    // @deprecated（配送は明細へ移した）が列と FK は Phase 2 まで残る。
    ref("OrderAcceptance", "assignedPlantId"),
    ref("OrderLine", "assignedPlantId"),
    ref("DeliveryOrder", "fromPlantId"),
    ref("MaterialPurchaseOrderItem", "plantId"),
    ref("MaterialReceipt", "plantId"),
    ref("PurchaseRequestItem", "plantId"),
    ref("WorkLocationGroup", "plantId"),
    ref("KioskDevice", "plantId"),
    ref("DisplayDevice", "plantId"),
  ],
  MaterialType: [
    // 素材品目の材種（RESTRICT）と、製品品目が**要求する**材種（SET NULL）。
    // 同じ表の別の列で、意味が逆（items.prisma 冒頭の注意）。
    ref("Item", "materialTypeId"),
    ref("Item", "requiresMaterialTypeId"),
    // 設計図の版が要求する材種（RESTRICT）— 仕様の移設先。
    ref("DesignVersion", "materialTypeId"),
    // SET NULL — 価格試算の材種が黙って「未設定」に化ける。価格試算は
    // input/result の JSON に材料原価を焼き込んであるので、列が null になっても
    // 金額は残る = 画面上は正しく見えたまま辿れなくなる。
    ref("Estimate", "materialTypeId"),
    // CASCADE — 材種の既定単価マトリクス（¥/1000mm）が丸ごと消える。
    // 仕入実績が無いときの材料原価はここしか無いので、消すなら人が先に
    // マトリクスを空にする（明示的な操作）ことを求める。
    ref("MaterialTypePrice", "materialTypeId"),
  ],
  StorageLocation: [
    ref("ItemInventory", "storageLocationId"),
    // SET NULL — 完成品の保管場所。在庫行だけ見て消すと、指示書側の
    // 「どこへ入れる予定だったか」が黙って消える。
    ref("WorkOrder", "storageLocationId"),
  ],
  WorkLocation: [
    ref("WorkOrderStepPlan", "workLocationId"),
    ref("WorkOrderStepActual", "workLocationId"),
    ref("KioskDevice", "defaultWorkLocationId"),
    // @deprecated（配送は明細へ移した）が列と FK は Phase 2 まで残る。
    ref("OrderAcceptance", "shippingWorkLocationId"),
    ref("OrderLine", "shippingWorkLocationId"),
    // CASCADE — 工程の許可作業場所リンクが黙って消える
    ref("ProcessStepWorkLocation", "workLocationId"),
  ],
  // 機種（作業場所マスタ OL11 の中）。
  MachineModel: [
    // SET NULL — 機械の機種が黙って外れ、「この機種用」の並びが崩れる。
    ref("WorkLocation", "machineModelId"),
    // RESTRICT — 加工プログラムの対象機種。消すとプログラムが黙って
    // 「機種を問わない」に広がるので、DB も止めるが先に同じ文言で止める。
    ref("DesignProgramMachineModel", "machineModelId"),
  ],
  ApprovalGroup: [ref("InspectionTemplate", "approvalGroupId")],
};

/**
 * SET NULL / CASCADE だが**意図して数えない**関連。テストはここに載っていれば
 * 見逃しとみなさない。足すときは理由を書くこと。
 */
export const IGNORED_REFERENCES: ReadonlyArray<
  MasterReference & { target: MasterTarget; reason: string }
> = [
  {
    // 取引先自身の属性行（CASCADE）。deleteBps が他の属性行と一緒に明示的に消す
    target: "BusinessPartner",
    model: "BpSalesRep",
    field: "bpId",
    reason: "own attribute rows (CASCADE); deleteBps removes them explicitly",
  },
  {
    // グループ自身のメンバー行（CASCADE）
    target: "ApprovalGroup",
    model: "ApprovalGroupMember",
    field: "groupId",
    reason: "own member rows (CASCADE)",
  },
  {
    // グループ自身の代理設定（CASCADE）
    target: "ApprovalGroup",
    model: "ApprovalDelegate",
    field: "groupId",
    reason: "own delegate rows (CASCADE)",
  },
  {
    // 承認依頼は依頼時点の flow_snapshot（グループ名込み）を持つ履歴。
    // スキーマが明示的に onDelete: SetNull と宣言している
    target: "ApprovalGroup",
    model: "ApprovalRequest",
    field: "groupId",
    reason: "history row carrying flow_snapshot; schema declares SetNull",
  },
  {
    // 顧客専用の製品コードは (品目, 顧客) の組についての対応表でしかなく、
    // 片側が消えれば意味を失う（CASCADE）。**削除を止めない** — 止めると
    // 「誰かが顧客品番を 1 件登録した品目はもう消せない」になり、独立した
    // 価値の無いメタデータのために業務データの整理ができなくなる。
    target: "Item",
    model: "CustomerProductCode",
    field: "itemId",
    reason: "pair-only mapping (CASCADE); has no value without either side",
  },
  {
    target: "BusinessPartner",
    model: "CustomerProductCode",
    field: "customerBpId",
    reason: "pair-only mapping (CASCADE); has no value without either side",
  },
  {
    // 取引先ごとの社外アクセス有効期限の既定（CASCADE）。取引先の付属設定で、
    // 取引先が無くなれば意味を失う。**削除を止めない** — 既定を 1 件設定した
    // だけの取引先を消せなくなるのは本末転倒。
    target: "BusinessPartner",
    model: "PortalLinkTerm",
    field: "bpId",
    reason: "own setting rows (CASCADE); has no value without the partner",
  },
  {
    // ポータルでの書類の見せ方（CASCADE）。有効期限の既定と同じ付属設定。
    target: "BusinessPartner",
    model: "PortalDisplaySetting",
    field: "bpId",
    reason: "own setting rows (CASCADE); has no value without the partner",
  },
  {
    // 取引先 × 書類種別の送付方法（CASCADE）。取引先の付属設定。
    target: "BusinessPartner",
    model: "BpDocumentDispatchSetting",
    field: "bpId",
    reason: "own setting rows (CASCADE); has no value without the partner",
  },
];

export interface MasterReferenceCount {
  /** 参照行の合計。0 なら削除してよい。 */
  total: number;
  /** `Model.field` → 件数（0 件のものは含めない）。 */
  byTable: Record<string, number>;
}

export function referenceKey(r: { model: string; field: string }): string {
  return `${r.model}.${r.field}`;
}

type CountDelegate = {
  count: (args: { where: Record<string, unknown> }) => Promise<number>;
};

function delegateFor(model: Prisma.ModelName): CountDelegate {
  const name = model.charAt(0).toLowerCase() + model.slice(1);
  return (prisma as unknown as Record<string, CountDelegate>)[name];
}

async function resolveIds(
  kind: MasterKind,
  ids: ReadonlyArray<number | string>,
): Promise<ReadonlyArray<number | string>> {
  if (kind !== "workLocationGroup") return ids;
  const rows = await prisma.workLocation.findMany({
    where: { groupId: { in: ids.map((id) => Number(id)) } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * マスタ行 `ids` を参照している行を、`MASTER_REFERENCES` の関連ごとに数える。
 * すべての削除 Server Action が同じ問いをここに投げる。
 */
export async function countMasterReferences(
  kind: MasterKind,
  ids: ReadonlyArray<number | string>,
): Promise<MasterReferenceCount> {
  const targetIds = await resolveIds(kind, ids);
  if (targetIds.length === 0) return { total: 0, byTable: {} };
  const refs = MASTER_REFERENCES[KIND_TARGET[kind]];
  const counts = await Promise.all(
    refs.map((r) =>
      delegateFor(r.model).count({
        where: { [r.field]: { in: [...targetIds] } },
      }),
    ),
  );
  const byTable: Record<string, number> = {};
  let total = 0;
  refs.forEach((r, i) => {
    const n = counts[i] ?? 0;
    if (n > 0) byTable[referenceKey(r)] = n;
    total += n;
  });
  return { total, byTable };
}
