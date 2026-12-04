/**
 * approvals.ts — N 段承認エンジン。server-only.
 *
 * 承認フローは書類種別ごとに 1 本（approval_flow_steps、承認設定 CA11 で編集）。
 * 依頼を出した時点で全段を approval_requests.flow_snapshot にコピーするので、
 * 進行中の書類はあとからフロー定義を編集されても当時の段数のまま進む。
 *
 * 1 書類につき PENDING の依頼は常に 1 行だけ（部分 unique index が保証）。
 * 段 N を閉じるのと段 N+1 を作るのは同一トランザクション。
 *
 * 承認できるかは 2 段構え:
 *   RBAC（checkPermission）— 呼び出し側の Server Action が行う門番
 *   グループ所属           — ここで判定する実ゲート（本人 or 期間内の代理）
 *
 * 判定そのもの（段が閉じるか・次は何段目か）は純ロジックの lib/approval-flow に
 * 置いてあり、画面と共用する。
 */

import { getLocale, getTranslations } from "next-intl/server";
import {
  docDisplayId,
  docDisplayNumber,
  requireDocRef,
  toDocRef,
} from "@/lib/doc-ref";
import { docRefNumber } from "@/lib/doc-ref-core";
import type { Prisma } from "../../generated/client/client";
import {
  type ApprovalDocInfo,
  conditionsFromJson,
  type FlowCondition,
  matchFlowRule,
} from "./approval-conditions";
import {
  type ApprovalMode,
  type ApprovalPhase,
  decideAfterApproval,
  type FlowStepSnapshot,
  remainingApprovers,
  stepFromSnapshot,
  stepsFromSnapshot,
} from "./approval-flow";
import { effectiveMemberWhere } from "./approval-membership";
import {
  type ApprovalPolicy,
  isApprovalPolicy,
  LEGACY_EMPTY,
  resolveApprovalNeed,
} from "./approval-policy-core";
import {
  APPROVAL_TARGET,
  type ApprovalTargetType,
  isApprovalTargetType,
} from "./approval-targets";
import { getCurrentActorId } from "./audit";
import {
  type ApprovalStepLayer,
  appendCustomValueSteps,
} from "./custom-value-approval-core";
import { prisma } from "./db";
import { designProgramChangeLabel } from "./design-program-changes-core";
import { docNumberOf } from "./doc-number";
import { type LocalizedText, localized } from "./format";
import { notify, notifyApprovalGroup } from "./notifications";
import { maskEmail } from "./portal-mail-core";

export type { ApprovalTargetType } from "./approval-targets";

/** uuid を業務キーにする書類（版など）の形の確認 — 不正な形で findUnique すると例外になる。 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── 履歴 Json（行ワークフローの遷移記録。承認とは別軸で各書類が持つ） ──────

export interface HistoryEntry {
  action: string;
  user: string | null;
  at: string; // ISO
  notes?: string;
}

/**
 * approval_requests.target_id に入れる値。番号を持つ書類は法人コード付きの
 * 参照（`CKK/ORD-…` — lib/doc-ref-core.ts）で指す。uuid やロット番号で指す
 * 対象はそのまま。書類が見つからないときは渡された id のまま（読み出しは
 * 何も当たらないだけ。**保存は createStepRequest が requireDocRef で止める**）。
 */
async function storedTargetId(
  targetType: string,
  targetId: string,
): Promise<string> {
  return (await toDocRef(targetType, targetId)) ?? targetId;
}

/**
 * 番号を持つ書類の参照（doc_ref）。targetId は id（`CKK~ORD-…`）・参照・
 * 番号だけ・旧番号のどれでもよい。書類が無い・番号だけで 2 つの法人に当たる
 * ときは null（呼び出し側は「書類が引けなかった」として扱う）。
 */
async function targetDocRef(
  targetType: string,
  targetId: string,
): Promise<string | null> {
  return toDocRef(targetType, targetId).catch(() => null);
}

/**
 * 通知のリンクに使う id。番号を DB が払い出す書類は法人コード付きの id
 * （`CKK~ORD-2026-00001`）— 同じ番号が 2 つの法人にあっても行き先が決まる。
 * フォーム回答・社内文書は番号が全社で一意のまま（月次の通し番号）なので、
 * 従来どおり番号だけで開く。uuid・ロット番号で指す対象はそのまま。
 */
async function targetLinkId(
  targetType: string,
  targetId: string,
): Promise<string> {
  if (targetType === "form_responses" || targetType === "internal_pages") {
    return docRefNumber(targetId);
  }
  return docDisplayId(targetType, await storedTargetId(targetType, targetId));
}
/** history Json 配列への追記（不正形は作り直す）。 */
export function appendHistory(
  history: unknown,
  entry: HistoryEntry,
): HistoryEntry[] {
  const list = Array.isArray(history) ? (history as HistoryEntry[]) : [];
  return [...list, entry];
}

// ─── フロー定義の照会 ───────────────────────────────────────────────────────

export interface FlowStepDef {
  stepNo: number;
  name: LocalizedText;
  /** 承認グループ宛の段。個人宛のときは null。 */
  groupId: number | null;
  groupName: LocalizedText;
  mode: ApprovalMode;
  /** カスタム段の承認者（フォームのみ・1..N 人）。グループとどちらか一方。 */
  approverUserIds?: string[];
  approverNames?: string[];
  /** 独自値の追加承認として足した段（lib/custom-value-approval-core）。 */
  layer?: ApprovalStepLayer;
}

/** 書類種別の承認フロー（stepNo 昇順）。未設定なら空配列。 */
export async function getApprovalFlow(
  targetType: ApprovalTargetType,
): Promise<FlowStepDef[]> {
  const rows = await prisma.approvalFlowStep.findMany({
    where: { targetType },
    include: { group: { select: { name: true } } },
    orderBy: { stepNo: "asc" },
  });
  return rows.map((r) => ({
    stepNo: r.stepNo,
    name: (r.name ?? { ja: "", en: "" }) as LocalizedText,
    groupId: r.groupId,
    groupName: (r.group.name ?? { ja: "", en: "" }) as LocalizedText,
    mode: r.mode as ApprovalMode,
  }));
}

/**
 * 書類種別の「独自値の追加承認」の段（stepNo 昇順）。未設定なら空配列 —
 * 何も足さない。通常のフローとは別建てで、依頼時に後ろへ連結する。
 */
export async function getCustomValueSteps(
  targetType: ApprovalTargetType,
): Promise<FlowStepDef[]> {
  const rows = await prisma.approvalCustomValueStep.findMany({
    where: { targetType },
    include: { group: { select: { name: true } } },
    orderBy: { stepNo: "asc" },
  });
  return rows.map((r) => ({
    stepNo: r.stepNo,
    name: (r.name ?? { ja: "", en: "" }) as LocalizedText,
    groupId: r.groupId,
    groupName: (r.group.name ?? { ja: "", en: "" }) as LocalizedText,
    mode: r.mode as ApprovalMode,
  }));
}

/** 独自値の追加承認の段が 1 本でも組まれているか。 */
export async function hasCustomValueSteps(
  targetType: ApprovalTargetType,
): Promise<boolean> {
  const count = await prisma.approvalCustomValueStep.count({
    where: { targetType },
  });
  return count > 0;
}

/**
 * フォーム 1 件分の承認フロー（form_approval_steps）。
 *
 * targetId は回答番号なので、回答 → フォーム → 段定義 とたどる。段が 0 本なら
 * 「未設定」— 呼び出し側がその旨を返す。
 */
export async function getFormApprovalFlow(
  responseNumber: string,
): Promise<FlowStepDef[]> {
  const response = await prisma.formResponse.findUnique({
    // 法人コード付きの参照で渡されても番号で引く。
    where: { responseNumber: docRefNumber(responseNumber) },
    select: { formId: true },
  });
  if (!response) return [];
  return getFormApprovalFlowByFormId(response.formId);
}

/** フォーム id から直接引く（設定画面・依頼前の確認用）。 */
export async function getFormApprovalFlowByFormId(
  formId: string,
): Promise<FlowStepDef[]> {
  const rows = await prisma.formApprovalStep.findMany({
    where: { formId },
    include: {
      group: { select: { name: true } },
      approvers: {
        include: { user: { select: { displayName: true, username: true } } },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: { stepNo: "asc" },
  });
  return rows.map((r) => ({
    stepNo: r.stepNo,
    name: (r.name ?? { ja: "", en: "" }) as LocalizedText,
    groupId: r.groupId,
    groupName: (r.group?.name ?? { ja: "", en: "" }) as LocalizedText,
    mode: r.mode as ApprovalMode,
    approverUserIds: r.approvers.map((a) => a.userId),
    approverNames: r.approvers.map(
      (a) => a.user.displayName || a.user.username,
    ),
  }));
}

/**
 * 承認フローの適用モード（approval_flows.apply_mode）。行が無ければ PRE
 * （= 承認後に適用・従来動作）。POST の意味は lib/flow-change-core.ts。
 */
export async function getApprovalApplyMode(
  targetType: ApprovalTargetType,
): Promise<string> {
  const row = await prisma.approvalFlow.findUnique({
    where: { targetType },
    select: { applyMode: true },
  });
  return row?.applyMode ?? "PRE";
}

/**
 * 依頼を出す前の判断: 承認を通す / 承認なしで進める / 依頼できない。
 *
 * 承認設定（CA11）の種別ごとのスイッチ（system_settings `approval_policy.<種別>`）
 * と段の数から決める。規則は lib/approval-policy-core.ts が唯一の定義
 * （スイッチが無い種別は従来どおり — 段なしで依頼を拒む種別と素通しする種別がある）。
 *
 * - `flow`    … startApprovalFlow で依頼を出す
 * - `skip`    … 承認なし。呼び出し側は最終承認されたときと同じ状態へ進める
 * - `blocked` … `error` を利用者へ返す
 */
export type ApprovalNeedResult =
  | { kind: "flow" }
  | { kind: "skip" }
  | { kind: "blocked"; error: string };

export async function approvalNeed(
  targetType: Exclude<ApprovalTargetType, "form_responses">,
): Promise<ApprovalNeedResult> {
  const [stepCount, setting] = await Promise.all([
    prisma.approvalFlowStep.count({ where: { targetType } }),
    prisma.systemSetting.findUnique({
      where: { key: `${APPROVAL_POLICY_NS}.${targetType}` },
      select: { value: true },
    }),
  ]);
  const policy = isApprovalPolicy(setting?.value) ? setting.value : null;
  const need = resolveApprovalNeed({
    policy,
    stepCount,
    legacyEmpty: LEGACY_EMPTY[targetType],
  });
  if (need !== "blocked") return { kind: need };
  const tr = await getTranslations();
  return {
    kind: "blocked",
    error: tr("approvals.engine.flowNotConfigured", {
      doc: APPROVAL_TARGET[targetType].label,
    }),
  };
}

/** system_settings の名前空間（`approval_policy.<種別>` = "on" | "off"）。 */
export const APPROVAL_POLICY_NS = "approval_policy";

/** 承認設定の一覧用: 種別ごとの保存済みスイッチ（無ければ null）。 */
export async function getApprovalPolicies(): Promise<
  Map<ApprovalTargetType, ApprovalPolicy | null>
> {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { startsWith: `${APPROVAL_POLICY_NS}.` } },
    select: { key: true, value: true },
  });
  const out = new Map<ApprovalTargetType, ApprovalPolicy | null>();
  for (const r of rows) {
    const t = r.key.slice(APPROVAL_POLICY_NS.length + 1);
    if (isApprovalTargetType(t) && isApprovalPolicy(r.value))
      out.set(t, r.value);
  }
  return out;
}

/**
 * その書類に承認が 1 つでも下りているか。
 *
 * 採番のリセットで番号が再利用されると、**前の書類の承認記録**を拾ってしまう
 * （target_id は業務キー文字列で FK が無い — 既知の性質）。書類の作成時刻より
 * 後の依頼だけを数えて、その取り違えを避ける。
 */
export async function hasAnyApproval(
  targetType: ApprovalTargetType,
  targetId: string,
  since: Date,
): Promise<boolean> {
  const count = await prisma.approvalRecord.count({
    where: {
      action: "APPROVED",
      request: {
        targetType,
        targetId: await storedTargetId(targetType, targetId),
        requestedAt: { gte: since },
      },
    },
  });
  return count > 0;
}

/**
 * **いまの承認ラウンド**の中で承認が 1 つでも下りているか。
 *
 * 差し戻し → 直して再提出 で新しいラウンドが始まる（startApprovalFlow は必ず
 * step_no = 1 の依頼から作る）。書類の作成時刻を起点に数えると前のラウンドの
 * 承認まで拾い、誰も承認していない再提出が「承認済みなので直せない」になる。
 * 起点 = 作成以降で最新の 1 段目の依頼。無ければ作成時刻（= hasAnyApproval）。
 */
export async function hasApprovalInCurrentRound(
  targetType: ApprovalTargetType,
  targetId: string,
  createdAt: Date,
): Promise<boolean> {
  const roundStart = await prisma.approvalRequest.findFirst({
    where: {
      targetType,
      targetId: await storedTargetId(targetType, targetId),
      stepNo: 1,
      requestedAt: { gte: createdAt },
    },
    orderBy: { requestedAt: "desc" },
    select: { requestedAt: true },
  });
  return hasAnyApproval(
    targetType,
    targetId,
    roundStart?.requestedAt ?? createdAt,
  );
}

/**
 * その人がこの書類の承認枠に入っている（入っていた）か。
 *
 * 承認を頼まれた人は、**その書類を読めなければ承認しようがない**。共有設定が
 * 「回答のみ」でも、承認者として指名された段の書類は開ける必要がある。
 * 承認枠（approval_request_approvers）は依頼時のスナップショットなので、
 * グループ宛・個人宛のどちらでも同じ判定で済む。押し終わったあとも読めるよう、
 * 進行中の依頼に限定しない。
 */
export async function isApproverOf(
  targetType: ApprovalTargetType,
  targetId: string,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return false;
  const count = await prisma.approvalRequestApprover.count({
    where: {
      userId,
      request: {
        targetType,
        targetId: await storedTargetId(targetType, targetId),
      },
    },
  });
  return count > 0;
}

/** そのフォームに段が 1 つ以上あるか。無ければ画面に出す文言を返す。 */
export async function assertFormFlowConfigured(
  formId: string,
): Promise<string | null> {
  const steps = await prisma.formApprovalStep.findMany({
    where: { formId },
    select: {
      stepNo: true,
      groupId: true,
      _count: { select: { approvers: true } },
    },
    orderBy: { stepNo: "asc" },
  });
  const tr = await getTranslations();
  if (steps.length === 0) return tr("approvals.engine.formFlowNotConfigured");

  // 承認者が 1 人もいない段があると、依頼を出しても誰も押せないまま止まる。
  // 保存時にも弾いているが、承認グループが空になった場合はここでしか気付けない。
  const empty = steps.filter(
    (s) => s.groupId == null && s._count.approvers === 0,
  );
  if (empty.length > 0)
    return tr("approvals.engine.noApproversForSteps", {
      steps: empty
        .map((s) => tr("approvals.engine.stepOrdinal", { n: s.stepNo }))
        .join("、"),
    });
  return null;
}

// ─── 条件付きフロー（approval_flow_rules）────────────────────────────────────

/** 条件付きフローのルール 1 本（優先順・有効のみ返す）。 */
export interface FlowRuleDef {
  id: number;
  name: LocalizedText;
  priority: number;
  isActive: boolean;
  conditions: FlowCondition[];
  steps: FlowStepDef[];
}

/**
 * 書類種別の有効な条件付きフロー（priority 昇順）。段が 0 のルールは
 * 使いようがないので除く（保存時の検証でも防いでいる — 二重の安全網）。
 */
export async function getApprovalFlowRules(
  targetType: ApprovalTargetType,
): Promise<FlowRuleDef[]> {
  const rows = await prisma.approvalFlowRule.findMany({
    where: { targetType, isActive: true },
    include: {
      steps: {
        include: { group: { select: { name: true } } },
        orderBy: { stepNo: "asc" },
      },
    },
    orderBy: { priority: "asc" },
  });
  return rows
    .filter((r) => r.steps.length > 0)
    .map((r) => ({
      id: r.id,
      name: (r.name ?? { ja: "", en: "" }) as LocalizedText,
      priority: r.priority,
      isActive: r.isActive,
      conditions: conditionsFromJson(r.conditions),
      steps: r.steps.map((s) => ({
        stepNo: s.stepNo,
        name: (s.name ?? { ja: "", en: "" }) as LocalizedText,
        groupId: s.groupId,
        groupName: (s.group.name ?? { ja: "", en: "" }) as LocalizedText,
        mode: s.mode as ApprovalMode,
      })),
    }));
}

/**
 * 条件評価に使う書類の属性を抽出する。キーは
 * lib/approval-conditions.ts の approvalConditionFields と一致させること。
 * 書類が見つからない・読めないときは null（→ ルールは使わず既定フロー）。
 */
export async function fetchApprovalDocInfo(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<ApprovalDocInfo | null> {
  switch (targetType) {
    case "order_acceptances": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.orderAcceptance.findUnique({
        where: { docRef },
        select: {
          items: {
            select: {
              quantity: true,
              unitPrice: true,
              amount: true,
              // 配送（§8）— 明細ごと。条件評価は「明細のどれかが一致すれば
              // 一致」（approval-conditions.ts の配列対応）。
              deliveryMethod: true,
              assignedPlantId: true,
            },
          },
        },
      });
      if (!row) return null;
      // 確定前は amount が null なので quantity × unitPrice で補完。
      const totalAmount = row.items.reduce((sum, it) => {
        if (it.amount != null) return sum + Number(it.amount);
        if (it.unitPrice != null)
          return sum + it.quantity * Number(it.unitPrice);
        return sum;
      }, 0);
      return {
        total_amount: totalAmount,
        delivery_method: [...new Set(row.items.map((it) => it.deliveryMethod))],
        assigned_plant_id: [
          ...new Set(
            row.items
              .map((it) => it.assignedPlantId)
              .filter((id): id is number => id != null)
              .map(String),
          ),
        ],
      };
    }
    case "work_orders": {
      const workOrderNumber = Number(targetId);
      if (!Number.isInteger(workOrderNumber)) return null;
      const row = await prisma.workOrder.findUnique({
        where: { workOrderNumber },
        select: { type: true, plannedQuantity: true },
      });
      if (!row) return null;
      return { type: row.type, planned_quantity: row.plannedQuantity };
    }
    case "material_purchase_orders": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.materialPurchaseOrder.findUnique({
        where: { docRef },
        select: { totalAmount: true },
      });
      if (!row) return null;
      return { total_amount: Number(row.totalAmount) };
    }
    case "purchase_requests": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.purchaseRequest.findUnique({
        where: { docRef },
        select: { _count: { select: { items: true } } },
      });
      if (!row) return null;
      return { item_count: row._count.items };
    }
    case "design_requests": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.designRequest.findUnique({
        where: { docRef },
        select: { trigger: true, kind: true, priority: true },
      });
      if (!row) return null;
      // キーは approval-conditions.ts の approvalConditionFields と一致必須。
      return { trigger: row.trigger, kind: row.kind, priority: row.priority };
    }
    case "form_responses": {
      const row = await prisma.formResponse.findUnique({
        where: { responseNumber: docRefNumber(targetId) },
        select: { form: { select: { kind: true } } },
      });
      if (!row) return null;
      return { form_kind: row.form.kind };
    }
    case "internal_pages": {
      const row = await prisma.internalPage.findUnique({
        where: { pageNumber: docRefNumber(targetId) },
        select: { pageNumber: true },
      });
      // 条件に使う属性は今のところ無い（approvalConditionFields も空）。
      // 書類が実在することだけを確かめて、空の属性を返す。
      return row ? {} : null;
    }
    case "work_order_flow_changes": {
      const row = await prisma.workOrderFlowChange.findUnique({
        where: { id: targetId },
        select: {
          workOrder: { select: { type: true, plannedQuantity: true } },
        },
      });
      if (!row) return null;
      return {
        wo_type: row.workOrder.type,
        wo_planned_quantity: row.workOrder.plannedQuantity,
      };
    }
    case "work_order_aborts": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.workOrderAbort.findUnique({
        where: { id: targetId },
        select: {
          workOrder: { select: { type: true, plannedQuantity: true } },
        },
      });
      if (!row) return null;
      return {
        wo_type: row.workOrder.type,
        wo_planned_quantity: row.workOrder.plannedQuantity,
      };
    }
    case "order_acceptance_cancel_requests": {
      const row = await prisma.orderAcceptanceCancelRequest.findUnique({
        where: { id: targetId },
        select: {
          acceptance: {
            select: {
              items: {
                select: {
                  quantity: true,
                  unitPrice: true,
                  amount: true,
                  // 配送（§8）— 明細ごと。
                  deliveryMethod: true,
                },
              },
            },
          },
        },
      });
      if (!row) return null;
      const totalAmount = row.acceptance.items.reduce((sum, it) => {
        if (it.amount != null) return sum + Number(it.amount);
        if (it.unitPrice != null)
          return sum + it.quantity * Number(it.unitPrice);
        return sum;
      }, 0);
      return {
        total_amount: totalAmount,
        delivery_method: [
          ...new Set(row.acceptance.items.map((it) => it.deliveryMethod)),
        ],
      };
    }
    case "delivery_orders": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.deliveryOrder.findUnique({
        where: { docRef },
        select: {
          fromPlantId: true,
          items: { select: { quantity: true } },
        },
      });
      if (!row) return null;
      // キーは approval-conditions.ts の approvalConditionFields と一致必須。
      return {
        total_quantity: row.items.reduce((sum, it) => sum + it.quantity, 0),
        from_plant_id: row.fromPlantId != null ? String(row.fromPlantId) : null,
      };
    }
    case "stock_takes": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.stockTake.findUnique({
        where: { docRef },
        select: {
          plantId: true,
          lines: { select: { bookQuantity: true, countedQuantity: true } },
        },
      });
      if (!row) return null;
      // 差異の件数は**数えた行のうち帳簿と違うもの**。未カウントは数えない
      // （「差異ゼロ」と「まだ数えていない」を同じ扱いにしない）。
      const differenceCount = row.lines.filter(
        (l) =>
          l.countedQuantity != null &&
          Number(l.countedQuantity) !== Number(l.bookQuantity),
      ).length;
      return {
        plant_id: String(row.plantId),
        difference_count: differenceCount,
      };
    }
    case "invoices":
    case "invoice_payments": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.invoice.findUnique({
        where: { docRef },
        select: { totalAmount: true },
      });
      if (!row) return null;
      return { total_amount: Number(row.totalAmount) };
    }
    case "design_versions": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.designVersion.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      // 条件に使う属性は無い（approvalConditionFields も空）。
      return row ? {} : null;
    }
    case "design_program_changes": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.designProgramChange.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      // 条件に使う属性は無い（approvalConditionFields も空）。
      return row ? {} : null;
    }
    case "portal_link_changes": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.portalLinkChange.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      // 条件に使う属性は無い（approvalConditionFields も空）。
      return row ? {} : null;
    }
    // 価格表は通常のフローも条件付きフローも持たない（独自値の追加承認だけ）。
    case "price_list_entries":
      return null;
  }
}

/**
 * 依頼時のフロー解決 — 条件付きフローが一致すればその段構成、なければ
 * 既定フロー。既定フローが未設定なら空配列（呼び出し側がエラーにする —
 * ルールは既定フローの**上書き**であり、単体では承認ゲートを作らない）。
 */
async function resolveFlowForTarget(
  targetType: ApprovalTargetType,
  targetId: string,
  customValues: boolean,
): Promise<FlowStepDef[]> {
  const base = await resolveBaseFlowForTarget(targetType, targetId);
  // 独自値の追加承認 — 書類に前の書類から引き継いでいない値があるときだけ、
  // 通常の段（既定 or 一致した条件付きフロー）の後ろに足す。段が無ければ何も
  // 足さない。価格表のように通常のフローを持たない書類では、これだけが段になる。
  if (!customValues || targetType === "form_responses") return base;
  const extra = await getCustomValueSteps(targetType);
  return appendCustomValueSteps(base, extra);
}

/** 通常の段（独自値の追加承認を足す前）。 */
async function resolveBaseFlowForTarget(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<FlowStepDef[]> {
  // フォームだけは**フォームごと**にフローを持つ（共通フローは見ない）。
  // 稟議・日報・点検簿が 1 本の承認を共有する理由が無いため、設定場所ごと
  // フォームの「承認」タブへ移してある。条件付きフロー（approval_flow_rules）
  // も使わない — 分岐が要るならフォームを分ければよい。
  if (targetType === "form_responses") return getFormApprovalFlow(targetId);

  const flow = await getApprovalFlow(targetType);
  if (flow.length === 0) return flow;
  const rules = await getApprovalFlowRules(targetType);
  if (rules.length === 0) return flow;
  const info = await fetchApprovalDocInfo(targetType, targetId);
  if (!info) return flow;
  const matched = matchFlowRule(rules, info);
  return matched ? matched.steps : flow;
}

/** フロー定義をスナップショット形に落とす。 */
function toSnapshot(flow: FlowStepDef[]): FlowStepSnapshot[] {
  return flow.map((s) => ({
    stepNo: s.stepNo,
    name: s.name,
    groupId: s.groupId,
    groupName: s.groupName,
    mode: s.mode,
    approverUserIds: s.approverUserIds ?? [],
    approverNames: s.approverNames ?? [],
    ...(s.layer ? { layer: s.layer } : {}),
  }));
}

// ─── 権限 ───────────────────────────────────────────────────────────────────

/**
 * actor がそのグループで承認できるか（本人が実効メンバー、または実効メンバーの
 * 期間内代理）。代理の場合は原承認者を返す — approval_records.delegate_for_id
 * に記録する。
 */
export async function resolveApprover(
  groupId: number | null | undefined,
  userId?: string | null,
  /**
   * 個人宛の段（グループ無し）を判定するための依頼 id。依頼時に張った
   * approval_request_approvers を唯一の根拠にする — 承認枠は依頼時点の
   * スナップショットなので、あとで段の宛先を変えても進行中の依頼は動かない。
   */
  requestId?: string | null,
): Promise<{ ok: boolean; delegateForId: string | null }> {
  const actor = userId ?? (await getCurrentActorId());
  if (!actor) return { ok: false, delegateForId: null };

  if (groupId == null) {
    if (!requestId) return { ok: false, delegateForId: null };
    const slot = await prisma.approvalRequestApprover.count({
      where: { approvalRequestId: requestId, userId: actor },
    });
    return { ok: slot > 0, delegateForId: null };
  }

  const now = new Date();
  const effective = effectiveMemberWhere(now);

  const direct = await prisma.approvalGroupMember.count({
    where: { groupId, userId: actor, group: { isActive: true }, ...effective },
  });
  if (direct > 0) return { ok: true, delegateForId: null };

  // 期間限定代理: 原承認者が今も実効メンバーであること
  const delegation = await prisma.approvalDelegate.findFirst({
    where: {
      groupId,
      delegateId: actor,
      validFrom: { lte: now },
      validUntil: { gte: now },
      group: { isActive: true },
      delegator: {
        approvalGroupMembers: {
          some: { groupId, group: { isActive: true }, ...effective },
        },
      },
    },
    select: { delegatorId: true },
  });
  if (delegation) return { ok: true, delegateForId: delegation.delegatorId };
  return { ok: false, delegateForId: null };
}

/**
 * actor が**いま**承認できるグループの id（resolveApprover のグループ宛の判定を
 * 一覧向けにまとめて引いたもの）。本人が実効メンバーのグループ + 期間内代理を
 * 任されていて、原承認者が今も実効メンバーのグループ。条件を変えるときは
 * resolveApprover と必ず一緒に直すこと（一覧と承認ボタンの答えが割れる）。
 */
export async function actableApprovalGroupIds(
  userId: string,
): Promise<number[]> {
  const now = new Date();
  const effective = effectiveMemberWhere(now);
  const [direct, delegations] = await Promise.all([
    prisma.approvalGroupMember.findMany({
      where: { userId, group: { isActive: true }, ...effective },
      select: { groupId: true },
    }),
    prisma.approvalDelegate.findMany({
      where: {
        delegateId: userId,
        validFrom: { lte: now },
        validUntil: { gte: now },
        group: { isActive: true },
      },
      select: {
        groupId: true,
        delegator: {
          select: {
            approvalGroupMembers: {
              where: { group: { isActive: true }, ...effective },
              select: { groupId: true },
            },
          },
        },
      },
    }),
  ]);
  const ids = new Set(direct.map((m) => m.groupId));
  for (const d of delegations) {
    if (d.delegator.approvalGroupMembers.some((m) => m.groupId === d.groupId)) {
      ids.add(d.groupId);
    }
  }
  return [...ids];
}

// ─── 画面向けの状態 ─────────────────────────────────────────────────────────

/**
 * 詳細画面の ActionCard / Stepper が必要とするものすべて。
 * 直列化可能な素の値だけ（Server Component から Client Component へ渡せる）。
 */
export interface ApprovalActionState {
  phase: ApprovalPhase;
  /** 現在の段（PENDING 以外は最後に進んでいた段）。 */
  stepNo: number;
  stepCount: number;
  stepLabel: string;
  groupLabel: string;
  mode: ApprovalMode;
  /** ログイン中のユーザーが今この段で承認・差し戻しできるか。 */
  canAct: boolean;
  /** ALL 段で、自分の枠は既に埋めたか。 */
  alreadyActed: boolean;
  /** ALL 段の未承認者（表示名）。 */
  remaining: { userId: string; name: string }[];
  /** フロー全段（Stepper 用）。 */
  steps: {
    stepNo: number;
    label: string;
    groupLabel: string;
    mode: ApprovalMode;
  }[];
}

const EMPTY_STATE: ApprovalActionState = {
  phase: "NONE",
  stepNo: 0,
  stepCount: 0,
  stepLabel: "",
  groupLabel: "",
  mode: "ANY",
  canAct: false,
  alreadyActed: false,
  remaining: [],
  steps: [],
};

/**
 * 段名・グループ名は DB の多言語 JSON（承認設定で「多言語」に入れたもの）。
 * 見ている人の言語で引く — 訳が無ければ ja へ落ちる（localized の規則）。
 */
function snapshotSteps(snapshot: unknown, locale: string) {
  return stepsFromSnapshot(snapshot).map((s) => ({
    stepNo: s.stepNo,
    label: localized(s.name, locale),
    groupLabel: localized(s.groupName, locale),
    mode: s.mode,
  }));
}

// ─── 書類の世代スコープ ─────────────────────────────────────────────────────
//
// approval_requests は書類を **表示番号の文字列**（targetId）で指す。FK では
// ないので、書類が消えても依頼行は残る。採番をリセットして同じ番号が再利用
// されると、新しい書類が前の（削除済み）書類の承認記録を引き継いで見えて
// しまう（dev で実際に発生: 作成前の「第一承認」が新しい注文請書に出た）。
//
// 依頼は必ず書類より後に作られるので、「書類の作成日時より古い依頼」は
// 別世代のもの。読み取り時にそこで切る。

/** 対象書類の作成日時（見つからない・キーが解釈できない場合は null）。 */
async function targetCreatedAt(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<Date | null> {
  switch (targetType) {
    case "order_acceptances": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.orderAcceptance.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "work_orders": {
      const workOrderNumber = Number(targetId);
      if (!Number.isInteger(workOrderNumber)) return null;
      const row = await prisma.workOrder.findUnique({
        where: { workOrderNumber },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "material_purchase_orders": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.materialPurchaseOrder.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "purchase_requests": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.purchaseRequest.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "design_requests": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.designRequest.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "form_responses": {
      const row = await prisma.formResponse.findUnique({
        where: { responseNumber: docRefNumber(targetId) },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "internal_pages": {
      const row = await prisma.internalPage.findUnique({
        where: { pageNumber: docRefNumber(targetId) },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "work_order_flow_changes": {
      // targetId は uuid（採番の再利用が無いので世代の混同は起きないが、
      // 判定の形は他書類とそろえておく）。
      const row = await prisma.workOrderFlowChange.findUnique({
        where: { id: targetId },
        select: { requestedAt: true },
      });
      return row?.requestedAt ?? null;
    }
    case "order_acceptance_cancel_requests": {
      const row = await prisma.orderAcceptanceCancelRequest.findUnique({
        where: { id: targetId },
        select: { requestedAt: true },
      });
      return row?.requestedAt ?? null;
    }
    case "work_order_aborts": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.workOrderAbort.findUnique({
        where: { id: targetId },
        select: { requestedAt: true },
      });
      return row?.requestedAt ?? null;
    }
    case "delivery_orders": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.deliveryOrder.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "stock_takes": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.stockTake.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "invoices":
    case "invoice_payments": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.invoice.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "design_versions": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.designVersion.findUnique({
        where: { id: targetId },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
    case "design_program_changes": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.designProgramChange.findUnique({
        where: { id: targetId },
        select: { requestedAt: true },
      });
      return row?.requestedAt ?? null;
    }
    case "portal_link_changes": {
      if (!UUID_RE.test(targetId)) return null;
      const row = await prisma.portalLinkChange.findUnique({
        where: { id: targetId },
        select: { requestedAt: true },
      });
      return row?.requestedAt ?? null;
    }
    case "price_list_entries": {
      const docRef = await targetDocRef(targetType, targetId);
      if (!docRef) return null;
      const row = await prisma.priceListEntry.findUnique({
        where: { docRef },
        select: { createdAt: true },
      });
      return row?.createdAt ?? null;
    }
  }
}

/**
 * 通知に載せる「人が読める番号」。承認は書類を **業務キー**（targetId）で
 * 指す（audit と同じ規約）が、その業務キーが必ずしも画面に出す表示番号と
 * 一致しない書類が 3 種類ある:
 *
 *   - 指示書（work_orders）: 業務キーはロット番号（int の通し連番。QR・監査・
 *     kiosk が使う）で、画面の表示番号は書類番号 WOR-FFFF-NNNNN
 *     （structure.md 「ロット番号は…／WO 番号は表示用」）。両者は別物。
 *   - 工程フロー変更依頼 / 注文請書キャンセル依頼: 業務キーは依頼行自体の
 *     uuid（対象書類ではなく依頼そのものを指す）。人が知りたいのは
 *     紐づく指示書・注文請書の番号で、uuid ではない。
 *
 * それ以外の書類種別は業務キーそのものが既に表示番号（ORD-/PO-/PRQ-/DSG-/
 * FRM-/DOC- …）なので、そのまま返す。解決できないとき（行が既に削除済み等）
 * は targetId をそのまま返す — 通知が「(不明)」になるより、後で意味を失う
 * かもしれない番号でも出しておくほうが読める。
 */
async function targetDisplayNumber(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<string> {
  switch (targetType) {
    case "work_orders": {
      const workOrderNumber = Number(targetId);
      if (!Number.isInteger(workOrderNumber)) return targetId;
      const row = await prisma.workOrder.findUnique({
        where: { workOrderNumber },
        select: { docRef: true },
      });
      return row ? docNumberOf(row) : targetId;
    }
    case "work_order_flow_changes": {
      const row = await prisma.workOrderFlowChange.findUnique({
        where: { id: targetId },
        select: { workOrder: { select: { docRef: true } } },
      });
      return row ? docNumberOf(row.workOrder) : targetId;
    }
    case "order_acceptance_cancel_requests": {
      const row = await prisma.orderAcceptanceCancelRequest.findUnique({
        where: { id: targetId },
        select: { acceptance: { select: { docRef: true } } },
      });
      return row ? docNumberOf(row.acceptance) : targetId;
    }
    case "work_order_aborts": {
      if (!UUID_RE.test(targetId)) return targetId;
      const row = await prisma.workOrderAbort.findUnique({
        where: { id: targetId },
        select: { workOrder: { select: { docRef: true } } },
      });
      return row ? docNumberOf(row.workOrder) : targetId;
    }
    case "design_versions": {
      // 版の uuid は人が読む番号ではない — 「製品コード v版番号」にする。
      if (!UUID_RE.test(targetId)) return targetId;
      const row = await prisma.designVersion.findUnique({
        where: { id: targetId },
        select: {
          version: true,
          item: { select: { code: true, name: true } },
        },
      });
      if (!row) return targetId;
      const product =
        row.item.code ?? localized(row.item.name as LocalizedText | null);
      return `${product} v${row.version}`;
    }
    case "design_program_changes": {
      // 申請の uuid は人が読む番号ではない — 「製品コード v版 / プログラム名」。
      if (!UUID_RE.test(targetId)) return targetId;
      const row = await prisma.designProgramChange.findUnique({
        where: { id: targetId },
        select: {
          payload: true,
          program: { select: { name: true } },
          designVersion: {
            select: {
              version: true,
              item: { select: { code: true, name: true } },
            },
          },
        },
      });
      if (!row) return targetId;
      return designProgramChangeLabel(row);
    }
    case "portal_link_changes": {
      // 申請の uuid は人が読む番号ではない — 「書類番号（宛先）」。
      if (!UUID_RE.test(targetId)) return targetId;
      const row = await prisma.portalLinkChange.findUnique({
        where: { id: targetId },
        select: {
          link: {
            select: { resourceType: true, resourceId: true, boundEmail: true },
          },
        },
      });
      if (!row) return targetId;
      const number = docDisplayNumber(
        row.link.resourceType,
        row.link.resourceId,
      );
      return row.link.boundEmail
        ? `${number}（${maskEmail(row.link.boundEmail)}）`
        : number;
    }
    default:
      // 番号を持つ書類は法人コードを落として番号だけにする（人が読む姿）。
      return docDisplayNumber(targetType, targetId);
  }
}

/**
 * 「この書類の依頼」を選ぶ where 句。書類が引けなかったときは番号だけで
 * 絞る（従来どおり）— 絞り込みを増やすだけで、正常系の見え方は変わらない。
 */
async function targetScope(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<Prisma.ApprovalRequestWhereInput> {
  const createdAt = await targetCreatedAt(targetType, targetId);
  const stored = await storedTargetId(targetType, targetId);
  return createdAt
    ? { targetType, targetId: stored, requestedAt: { gte: createdAt } }
    : { targetType, targetId: stored };
}

/**
 * 対象の承認状態を組み立てる。PENDING の依頼が無ければ、最後に閉じた依頼
 * （承認済 / 差し戻し）から phase を決める。どちらも無ければ NONE。
 */
export async function fetchApprovalState(
  targetType: ApprovalTargetType,
  targetId: string,
  userId?: string | null,
): Promise<ApprovalActionState> {
  const actor = userId ?? (await getCurrentActorId());
  const locale = await getLocale();
  const scope = await targetScope(targetType, targetId);
  const pending = await prisma.approvalRequest.findFirst({
    where: { ...scope, status: "PENDING" },
    include: {
      approvers: {
        include: { user: { select: { displayName: true } } },
        orderBy: { userId: "asc" },
      },
    },
  });

  if (!pending) {
    // 閉じた依頼から局面を決める（最後の 1 件）
    const last = await prisma.approvalRequest.findFirst({
      where: scope,
      orderBy: [{ stepNo: "desc" }, { requestedAt: "desc" }],
    });
    if (!last) return EMPTY_STATE;
    const steps = snapshotSteps(last.flowSnapshot, locale);
    const step = stepFromSnapshot(last.flowSnapshot, last.stepNo);
    return {
      ...EMPTY_STATE,
      phase: last.status === "REJECTED" ? "REJECTED" : "APPROVED",
      stepNo: last.stepNo,
      stepCount: last.stepCount,
      stepLabel: step ? localized(step.name, locale) : "",
      groupLabel: step ? localized(step.groupName, locale) : "",
      mode: last.mode as ApprovalMode,
      steps,
    };
  }

  const auth = await resolveApprover(pending.groupId, actor, pending.id);
  const step = stepFromSnapshot(pending.flowSnapshot, pending.stepNo);
  const mode = pending.mode as ApprovalMode;
  // ALL は「自分（or 代理元）の枠が空いているか」まで見る
  const slotOwner = auth.delegateForId ?? actor;
  const mySlot = pending.approvers.find((a) => a.userId === slotOwner);
  const alreadyActed =
    mode === "ALL" && mySlot != null && mySlot.actedAt != null;
  const canAct =
    auth.ok && (mode === "ANY" || (mySlot != null && mySlot.actedAt == null));

  return {
    phase: "PENDING",
    stepNo: pending.stepNo,
    stepCount: pending.stepCount,
    stepLabel: step ? localized(step.name, locale) : "",
    groupLabel: step ? localized(step.groupName, locale) : "",
    mode,
    canAct,
    alreadyActed,
    remaining:
      mode === "ALL"
        ? pending.approvers
            .filter((a) => a.actedAt == null)
            .map((a) => ({ userId: a.userId, name: a.user.displayName }))
        : [],
    steps: snapshotSteps(pending.flowSnapshot, locale),
  };
}

// ─── 遷移 ───────────────────────────────────────────────────────────────────

/** 依頼行 + その段の承認枠をトランザクション内で作る。 */
async function createStepRequest(
  tx: Prisma.TransactionClient,
  input: {
    targetType: ApprovalTargetType;
    targetId: string;
    stepNo: number;
    stepCount: number;
    snapshot: FlowStepSnapshot[];
    requestedBy: string | null;
    notes?: string;
  },
): Promise<{ id: string; groupId: number | null; mode: ApprovalMode }> {
  const step = input.snapshot.find((s) => s.stepNo === input.stepNo);
  const row = await tx.approvalRequest.create({
    data: {
      targetType: input.targetType,
      // 保存するのは法人コード付きの参照（番号だけを保存しない）。
      targetId: await requireDocRef(input.targetType, input.targetId, tx),
      stepNo: input.stepNo,
      stepCount: input.stepCount,
      groupId: step?.groupId ?? null,
      mode: step?.mode ?? "ANY",
      flowSnapshot: input.snapshot as unknown as Prisma.InputJsonValue,
      requestedBy: input.requestedBy,
      notes: input.notes,
    },
    select: { id: true, groupId: true, mode: true },
  });
  // 依頼時点の実効メンバーを承認枠として張る。
  // ANY では表示・通知用、ALL では必須チェックリストになる。
  if (step) {
    // カスタム段は指名された人がそのまま承認枠。グループを引く必要がない。
    const members = (step.approverUserIds ?? []).length
      ? (step.approverUserIds ?? []).map((userId) => ({ userId }))
      : step.groupId == null
        ? []
        : await tx.approvalGroupMember.findMany({
            where: {
              groupId: step.groupId,
              group: { isActive: true },
              ...effectiveMemberWhere(new Date()),
            },
            select: { userId: true },
          });
    if (members.length > 0) {
      await tx.approvalRequestApprover.createMany({
        data: members.map((m) => ({
          approvalRequestId: row.id,
          userId: m.userId,
        })),
        skipDuplicates: true,
      });
    }
  }
  return { ...row, mode: row.mode as ApprovalMode };
}

/** 承認者へ「承認してください」を送る（失敗しても業務処理は止めない）。 */
async function notifyStepStart(
  targetType: ApprovalTargetType,
  targetId: string,
  step: FlowStepSnapshot | undefined,
  requestId: string,
): Promise<void> {
  if (!step) return;
  try {
    const tr = await getTranslations();
    // ALL 段はまだ押していない対象者だけに送る
    const userIds =
      step.mode === "ALL"
        ? (
            await prisma.approvalRequestApprover.findMany({
              where: { approvalRequestId: requestId, actedAt: null },
              select: { userId: true },
            })
          ).map((a) => a.userId)
        : undefined;
    // 誰からの依頼かを本文に載せる。件名は書類種別・番号・段名で既に長く、
    // 端末の通知では折り返しで切れる。段が進んでも依頼者は最初に出した人の
    // まま（createStepRequest が requestedBy を引き継ぐ）で、途中の承認者では
    // ない — 承認者が知りたいのは「誰の依頼か」なのでこれで正しい。
    const request = await prisma.approvalRequest.findUnique({
      where: { id: requestId },
      select: { requestedByUser: { select: { displayName: true } } },
    });
    const requesterName = request?.requestedByUser?.displayName;
    const displayNumber = await targetDisplayNumber(targetType, targetId);
    const payload = {
      type: "APPROVAL_REQUEST" as const,
      title: tr("approvals.engine.approvalRequestTitle", {
        doc: APPROVAL_TARGET[targetType].label,
        targetId: displayNumber,
        stepName: localized(step.name, await getLocale()),
      }),
      message: requesterName
        ? tr("approvals.engine.requesterMessage", { name: requesterName })
        : undefined,
      // 承認管理の一覧ではなく当の書類を開く（承認操作は書類詳細の
      // ActionCard にある — design.md §10.9）。承認結果通知と同じ行き先。
      linkPath: APPROVAL_TARGET[targetType].href(
        await targetLinkId(targetType, targetId),
      ),
    };
    if (step.groupId == null) {
      // カスタム段 — 指名された人にだけ送る（代理はグループの仕組みなので無い）。
      // ALL のときは、まだ押していない人だけに絞る（userIds と同じ考え方）。
      const named = userIds ?? step.approverUserIds ?? [];
      if (named.length > 0) await notify({ ...payload, userIds: named });
    } else {
      await notifyApprovalGroup(step.groupId, { ...payload, userIds });
    }
  } catch (e) {
    console.error("[approvals] 承認依頼通知に失敗:", e); // i18n-ignore — サーバーログのみ（Loki）、UI に出ない
  }
}

/**
 * 承認フローを開始する（1 段目の依頼を作る）。
 * 同一対象の PENDING が既にあれば何もしない（冪等 — 二重送信対策）。
 */
export async function startApprovalFlow(input: {
  targetType: ApprovalTargetType;
  targetId: string;
  notes?: string;
  /**
   * 書類が独自値（前の書類から引き継いでいない値）を持っているか。true なら
   * 承認設定（CA11）の「独自値の追加承認」の段を通常の段の後ろに足す。
   * 判定は書類ごと（lib/approval-targets.ts CUSTOM_VALUE_TARGETS）。
   */
  customValues?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const tr = await getTranslations();
  // 条件付きフロー（approval_flow_rules）を書類の属性で解決する。
  // 一致すればその段構成、なければ既定フロー。以降は従来と同じ
  // （スナップショットに落ちるので、進行中の扱いに違いは無い）。
  const flow = await resolveFlowForTarget(
    input.targetType,
    input.targetId,
    input.customValues ?? false,
  );
  if (flow.length === 0) {
    return {
      ok: false,
      error:
        input.targetType === "form_responses"
          ? tr("approvals.engine.formFlowNotConfigured")
          : tr("approvals.engine.flowNotConfigured", {
              doc: APPROVAL_TARGET[input.targetType].label,
            }),
    };
  }
  const actor = await getCurrentActorId();
  const snapshot = toSnapshot(flow);

  // PENDING は番号ごとに 1 行（部分 unique index）。自分の世代のものなら
  // 二重依頼なので成功として返す。前の（削除済み）書類が残した行だった場合は
  // 作成が index で必ず落ちるので、黙って成功と言わずに理由を返す。
  const existing = await prisma.approvalRequest.findFirst({
    where: {
      targetType: input.targetType,
      targetId: await storedTargetId(input.targetType, input.targetId),
      status: "PENDING",
    },
    select: { id: true, requestedAt: true },
  });
  if (existing) {
    const createdAt = await targetCreatedAt(input.targetType, input.targetId);
    if (!createdAt || existing.requestedAt >= createdAt) return { ok: true };
    return {
      ok: false,
      error: tr("approvals.engine.staleApprovalRequest", {
        targetId: input.targetId,
      }),
    };
  }

  let created: { id: string };
  try {
    created = await prisma.$transaction((tx) =>
      createStepRequest(tx, {
        targetType: input.targetType,
        targetId: input.targetId,
        stepNo: 1,
        stepCount: snapshot.length,
        snapshot,
        requestedBy: actor,
        notes: input.notes,
      }),
    );
  } catch (e) {
    // 同時依頼が部分 unique index（approval_requests_pending_unique）で衝突
    // → 相手の依頼が成立しているので成功として返す
    if ((e as { code?: string }).code === "P2002") return { ok: true };
    throw e;
  }

  await notifyStepStart(
    input.targetType,
    input.targetId,
    snapshot[0],
    created.id,
  );
  return { ok: true };
}

export interface ActOnStepResult {
  ok: boolean;
  error?: string;
  /** この段が閉じたか（ALL で枠が残ると false）。 */
  stepClosed: boolean;
  /** フロー全段が終わったか。 */
  flowCompleted: boolean;
  /** ALL 段の残り人数（閉じていれば 0）。 */
  remaining: number;
}

const ACT_FAILED = (error: string): ActOnStepResult => ({
  ok: false,
  error,
  stepClosed: false,
  flowCompleted: false,
  remaining: 0,
});

/**
 * 現在の段に対して承認 / 差し戻しを記録する。
 *
 * 差し戻しは 1 件で段を閉じる（モードに依らない）。承認は ANY なら 1 件、
 * ALL なら全枠が埋まったときに閉じる。段が閉じてまだ後続があれば、同じ
 * トランザクションで次段の依頼を作る — スナップショットは進行中の依頼から
 * 引き継ぐので、途中でフロー定義が変わっても影響されない。
 */
export async function actOnCurrentStep(input: {
  targetType: ApprovalTargetType;
  targetId: string;
  action: "APPROVED" | "REJECTED";
  comment?: string;
}): Promise<ActOnStepResult> {
  const tr = await getTranslations();
  const actor = await getCurrentActorId();
  if (!actor) return ACT_FAILED(tr("approvals.engine.noApprovalPermission"));

  const request = await prisma.approvalRequest.findFirst({
    where: {
      targetType: input.targetType,
      targetId: await storedTargetId(input.targetType, input.targetId),
      status: "PENDING",
    },
    include: { approvers: { select: { userId: true, actedAt: true } } },
  });
  if (!request) return ACT_FAILED(tr("approvals.engine.noPendingRequest"));

  const auth = await resolveApprover(request.groupId, actor, request.id);
  if (!auth.ok) {
    return ACT_FAILED(
      tr("approvals.engine.noApprovalPermissionDelegateNotApplicable"),
    );
  }
  const mode = request.mode as ApprovalMode;
  const slotOwner = auth.delegateForId ?? actor;
  const snapshot = stepsFromSnapshot(request.flowSnapshot);
  const stepCount = request.stepCount;

  // ALL は自分の枠が空いていることが前提
  if (mode === "ALL" && input.action === "APPROVED") {
    const mySlot = request.approvers.find((a) => a.userId === slotOwner);
    if (!mySlot) {
      return ACT_FAILED(tr("approvals.engine.notApproverForStep"));
    }
    if (mySlot.actedAt != null) {
      return ACT_FAILED(tr("approvals.engine.alreadyApprovedStep"));
    }
  }

  const outcome = await prisma.$transaction(async (tx) => {
    if (input.action === "REJECTED") {
      // 差し戻しは段を即座に閉じる。条件付き更新で同時実行を 1 件に絞る。
      const res = await tx.approvalRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: { status: "REJECTED" },
      });
      if (res.count !== 1) return null;
      await tx.approvalRecord.create({
        data: {
          approvalRequestId: request.id,
          approverId: actor,
          delegateForId: auth.delegateForId,
          action: "REJECTED",
          comment: input.comment,
        },
      });
      await tx.approvalRequestApprover.updateMany({
        where: { approvalRequestId: request.id, userId: slotOwner },
        data: { actedAt: new Date(), actedBy: actor },
      });
      return { stepClosed: true, flowCompleted: false, remaining: 0 };
    }

    // ── 承認 ──
    if (mode === "ALL") {
      // 枠を 1 つだけ claim（同時押しはどちらか一方だけが成立）
      const claimed = await tx.approvalRequestApprover.updateMany({
        where: {
          approvalRequestId: request.id,
          userId: slotOwner,
          actedAt: null,
        },
        data: { actedAt: new Date(), actedBy: actor },
      });
      if (claimed.count !== 1) return null;
    } else {
      // ANY は依頼行そのものを claim
      const res = await tx.approvalRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: { status: "APPROVED" },
      });
      if (res.count !== 1) return null;
      await tx.approvalRequestApprover.updateMany({
        where: { approvalRequestId: request.id, userId: slotOwner },
        data: { actedAt: new Date(), actedBy: actor },
      });
    }

    await tx.approvalRecord.create({
      data: {
        approvalRequestId: request.id,
        approverId: actor,
        delegateForId: auth.delegateForId,
        action: "APPROVED",
        comment: input.comment,
      },
    });

    // トランザクション内で枠を読み直して判定する
    const slots = await tx.approvalRequestApprover.findMany({
      where: { approvalRequestId: request.id },
      select: { userId: true, actedAt: true },
    });
    const decision = decideAfterApproval({
      mode,
      required: slots,
      stepNo: request.stepNo,
      stepCount,
    });

    if (mode === "ALL" && decision.stepClosed) {
      await tx.approvalRequest.update({
        where: { id: request.id },
        data: { status: "APPROVED" },
      });
    }

    let nextRequestId: string | null = null;
    if (decision.nextStepNo != null) {
      const next = await createStepRequest(tx, {
        targetType: input.targetType,
        targetId: input.targetId,
        stepNo: decision.nextStepNo,
        stepCount,
        snapshot,
        requestedBy: request.requestedBy,
      });
      nextRequestId = next.id;
    }

    return {
      stepClosed: decision.stepClosed,
      flowCompleted: decision.flowCompleted,
      remaining: decision.stepClosed ? 0 : remainingApprovers(slots).length,
      nextStepNo: decision.nextStepNo,
      nextRequestId,
    };
  });

  if (!outcome) return ACT_FAILED(tr("approvals.engine.alreadyProcessed"));

  // ── 通知（tx 外・ベストエフォート） ──
  const nextStepNo = "nextStepNo" in outcome ? outcome.nextStepNo : null;
  const nextRequestId =
    "nextRequestId" in outcome ? outcome.nextRequestId : null;
  if (nextStepNo != null && nextRequestId) {
    await notifyStepStart(
      input.targetType,
      input.targetId,
      snapshot.find((s) => s.stepNo === nextStepNo),
      nextRequestId,
    );
  }
  // 依頼者へ結果を伝えるのは、フローが終わった / 差し戻された ときだけ。
  // 途中の段まで一々知らせると通知が埋まる。
  const finished = input.action === "REJECTED" || outcome.flowCompleted;
  if (finished && request.requestedBy && request.requestedBy !== actor) {
    try {
      const displayNumber = await targetDisplayNumber(
        input.targetType,
        input.targetId,
      );
      await notify({
        userIds: [request.requestedBy],
        type: "APPROVAL_RESULT",
        title:
          input.action === "APPROVED"
            ? tr("approvals.engine.resultApprovedTitle", {
                doc: APPROVAL_TARGET[input.targetType].label,
                targetId: displayNumber,
              })
            : tr("approvals.engine.resultRejectedTitle", {
                doc: APPROVAL_TARGET[input.targetType].label,
                targetId: displayNumber,
              }),
        message: input.comment ?? undefined,
        linkPath: APPROVAL_TARGET[input.targetType].href(
          await targetLinkId(input.targetType, input.targetId),
        ),
      });
    } catch (e) {
      console.error("[approvals] 承認結果通知に失敗:", e); // i18n-ignore — サーバーログのみ（Loki）、UI に出ない
    }
  }

  return {
    ok: true,
    stepClosed: outcome.stepClosed,
    flowCompleted: outcome.flowCompleted,
    remaining: outcome.remaining,
  };
}

/** 進行中の承認を取り下げる（書類のキャンセル時）。承認枠は cascade で消える。 */
export async function cancelApprovalFlow(input: {
  targetType: ApprovalTargetType;
  targetId: string;
}): Promise<void> {
  await prisma.approvalRequest.deleteMany({
    where: {
      targetType: input.targetType,
      targetId: await storedTargetId(input.targetType, input.targetId),
      status: "PENDING",
    },
  });
}

// ─── 履歴表示 ───────────────────────────────────────────────────────────────

export interface ApprovalTrailEntry {
  stepNo: number;
  stepLabel: string;
  status: string;
  mode: ApprovalMode;
  requestedAt: string;
  /** ALL 段の進捗（ANY 段は null）。 */
  progress: { approved: number; required: number } | null;
  records: {
    approver: string;
    delegateFor: string | null;
    action: string;
    comment: string | null;
    actedAt: string;
  }[];
}

/** 対象の承認記録（依頼 + 記録、承認者名解決済み）を段の昇順で取得。 */
export async function fetchApprovalTrail(
  targetType: ApprovalTargetType,
  targetId: string,
): Promise<ApprovalTrailEntry[]> {
  const tr = await getTranslations();
  const locale = await getLocale();
  const rows = await prisma.approvalRequest.findMany({
    where: await targetScope(targetType, targetId),
    include: {
      approvers: { select: { actedAt: true } },
      records: {
        include: {
          approver: { select: { displayName: true } },
          delegateFor: { select: { displayName: true } },
        },
        orderBy: { actedAt: "asc" },
      },
    },
    orderBy: [{ stepNo: "asc" }, { requestedAt: "asc" }],
  });
  return rows.map((r) => {
    const step = stepFromSnapshot(r.flowSnapshot, r.stepNo);
    const mode = r.mode as ApprovalMode;
    return {
      stepNo: r.stepNo,
      stepLabel: step
        ? localized(step.name, locale)
        : tr("approvals.engine.stepOrdinal", { n: r.stepNo }),
      status: r.status,
      mode,
      requestedAt: r.requestedAt.toISOString(),
      progress:
        mode === "ALL"
          ? {
              approved: r.approvers.filter((a) => a.actedAt != null).length,
              required: r.approvers.length,
            }
          : null,
      records: r.records.map((rec) => ({
        approver: rec.approver.displayName,
        delegateFor: rec.delegateFor?.displayName ?? null,
        action: rec.action,
        comment: rec.comment,
        actedAt: rec.actedAt.toISOString(),
      })),
    };
  });
}

/** 書類種別の 1 段目の承認グループ（フロー外からの通知宛先に使う）。 */
export async function firstStepGroupId(
  targetType: ApprovalTargetType,
): Promise<number | null> {
  const row = await prisma.approvalFlowStep.findFirst({
    where: { targetType },
    orderBy: { stepNo: "asc" },
    select: { groupId: true },
  });
  return row?.groupId ?? null;
}
