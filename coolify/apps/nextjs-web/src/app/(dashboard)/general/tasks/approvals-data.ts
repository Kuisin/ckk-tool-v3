/**
 * approvals-data.ts — 未処理一覧 (GT11) の承認セクションのデータソース
 * （旧 承認管理 PD03 の横断一覧）。
 *
 * PENDING の approval_requests のうち、**自分が承認する番のもの**を対象種別
 * （注文請書 / 指示書 / 素材発注書 / 購買依頼 …）横断で一覧する。絞り込みの
 * 定義は lib/approval-inbox-core.ts（承認ボタンの判定 resolveApprover と同じ）。
 * `approve:READ` はこのタブを出すかどうかの門で、行を見せる根拠ではない —
 * 以前は全件を出していて、他部門の依頼まで誰にでも見えていた。
 *
 * 旧データ補完（依頼行のない承認依頼中を行ワークフロー列から合成していた分岐）は
 * 廃止した — マイグレーション 20260908090000_approval_flows が進行中の全書類に
 * 実体の依頼行を作るため。
 */

import { getTranslations } from "next-intl/server";
import { appList } from "@/lib/app-list";
import { stepFromSnapshot } from "@/lib/approval-flow";
import { approvalInboxWhere } from "@/lib/approval-inbox-core";
import { APPROVAL_TARGET, isApprovalTargetType } from "@/lib/approval-targets";
import { actableApprovalGroupIds } from "@/lib/approvals";
import { checkPermission, sessionUserId } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { designProgramChangeLabel } from "@/lib/design-program-changes-core";
import { formatDocNumber } from "@/lib/doc-number";
import { docDisplayId, docDisplayNumber } from "@/lib/doc-ref";
import { localized } from "@/lib/format";

/** 承認管理 (PD03) の 1 行（client-safe）。 */
export interface ApprovalRequestRow {
  id: string;
  targetType: string; // work_orders | material_purchase_orders | order_acceptances | purchase_requests
  /** 書類を指す id（ロット番号 int / `CKK~PO-…` / `CKK~ORD-…` — リンクに使う）。 */
  targetId: string;
  /** 表示用番号（番号だけ。指示書はロット番号 → 書類番号 WOR-… へ解決済み）。 */
  targetDisplay: string;
  /** 何段目か（1 起点）と総段数 — 「2/3」と出す。 */
  stepNo: number;
  stepCount: number;
  /** 段の名称（依頼時点のスナップショット由来）。 */
  stepLabel: string;
  mode: "ANY" | "ALL";
  /** ALL 段の進捗。ANY 段は required=0。 */
  approvedCount: number;
  requiredCount: number;
  requestedBy: string; // displayName 解決済み
  requestedAt: string | null;
  notes: string | null;
  /**
   * 対象書類を開く READ 権限があるか。false = 開いても AccessDenied になる。
   * 遷移は止めず（承認そのものは別途 書類詳細で行う）、一覧にバッジを出して
   * 「押しても見られない」ことを先に知らせるためだけに使う。
   * 判定不能な未知の種別は true（根拠なく警告を出さない）。
   */
  canReadTarget: boolean;
}

/**
 * 対象種別ごとに「その書類を開けるか」を判定する（種別ごとに 1 回）。
 *
 * 判定は書類ページのゲート requireAppRead と**同じ経路**
 * （appList.requiredPermission → checkPermission(code, "READ")）を通す。
 * ここだけ独自に判定すると、バッジとゲートの答えが食い違って嘘をつく。
 *
 * checkPermission の権限集合はリクエスト単位でメモ化されている（lib/authz）
 * ため、種別が 4 つでも追加のクエリは発生しない。
 */
async function readableTargetTypes(
  targetTypes: Iterable<string>,
): Promise<Set<string>> {
  const readable = new Set<string>();
  await Promise.all(
    [...new Set(targetTypes)].map(async (targetType) => {
      if (!isApprovalTargetType(targetType)) return;
      const app = appList.find(
        (a) => a.key === APPROVAL_TARGET[targetType].appKey,
      );
      // 権限不要アプリ（requiredPermission === null）はログインだけで開ける。
      if (!app) return;
      if (app.requiredPermission === null) {
        readable.add(targetType);
        return;
      }
      const authz = await checkPermission(app.requiredPermission, "READ");
      if (authz.ok) readable.add(targetType);
    }),
  );
  return readable;
}

/** 承認依頼中一覧 (PD03) — 自分が承認する番の PENDING の依頼。依頼日時の昇順。 */
export async function fetchPendingApprovalRequests(): Promise<
  ApprovalRequestRow[]
> {
  const tr = await getTranslations();
  const userId = await sessionUserId();
  if (!userId) return [];
  const groupIds = await actableApprovalGroupIds(userId);
  const requests = await prisma.approvalRequest.findMany({
    where: approvalInboxWhere(userId, groupIds),
    include: {
      requestedByUser: { select: { displayName: true } },
      approvers: { select: { actedAt: true } },
    },
    orderBy: { requestedAt: "asc" },
  });

  const readable = await readableTargetTypes(requests.map((r) => r.targetType));

  // 指示書の target_id はロット番号（int 文字列）— 表示は書類番号へ解決する。
  const woNumbers = requests
    .filter((r) => r.targetType === "work_orders")
    .map((r) => Number(r.targetId))
    .filter((n) => Number.isInteger(n) && n >= 1);
  const woDocNumbers = new Map<string, string>(
    woNumbers.length
      ? (
          await prisma.workOrder.findMany({
            where: { workOrderNumber: { in: woNumbers } },
            select: { workOrderNumber: true, docRef: true },
          })
        ).map((w) => [String(w.workOrderNumber), formatDocNumber("WOR", w)])
      : [],
  );

  // 対象が「申請そのもの」（uuid）の種別は、人が見たい親の書類の番号へ解決する。
  // そのまま出すと対象番号の欄に uuid が並び、どの指示書・注文請書の件か読めない
  // （行のリンクは中継ページが親へ送るので、欠けているのは表示だけ）。
  const idsOf = (type: string) =>
    requests.filter((r) => r.targetType === type).map((r) => r.targetId);
  const [flowChanges, aborts, cancelRequests, programChanges, linkChanges] =
    await Promise.all([
      idsOf("work_order_flow_changes").length
        ? prisma.workOrderFlowChange.findMany({
            where: { id: { in: idsOf("work_order_flow_changes") } },
            select: { id: true, workOrder: { select: { docRef: true } } },
          })
        : [],
      idsOf("work_order_aborts").length
        ? prisma.workOrderAbort.findMany({
            where: { id: { in: idsOf("work_order_aborts") } },
            select: { id: true, workOrder: { select: { docRef: true } } },
          })
        : [],
      idsOf("order_acceptance_cancel_requests").length
        ? prisma.orderAcceptanceCancelRequest.findMany({
            where: { id: { in: idsOf("order_acceptance_cancel_requests") } },
            select: { id: true, acceptance: { select: { docRef: true } } },
          })
        : [],
      // 加工プログラムの変更 — 「製品コード v図面の版 / プログラム名」で出す。
      idsOf("design_program_changes").length
        ? prisma.designProgramChange.findMany({
            where: { id: { in: idsOf("design_program_changes") } },
            select: {
              id: true,
              payload: true,
              program: { select: { name: true } },
              designVersion: {
                select: {
                  version: true,
                  item: { select: { code: true, name: true } },
                },
              },
            },
          })
        : [],
      // 社外アクセスの変更 — 書類の番号（リンクが指す書類）で出す。
      idsOf("portal_link_changes").length
        ? prisma.portalLinkChange.findMany({
            where: { id: { in: idsOf("portal_link_changes") } },
            select: {
              id: true,
              link: { select: { resourceType: true, resourceId: true } },
            },
          })
        : [],
    ]);
  const parentDocNumbers = new Map<string, string>([
    ...linkChanges.map(
      (c) =>
        [
          `portal_link_changes:${c.id}`,
          docDisplayNumber(c.link.resourceType, c.link.resourceId),
        ] as const,
    ),
    ...flowChanges.map(
      (c) =>
        [
          `work_order_flow_changes:${c.id}`,
          formatDocNumber("WOR", c.workOrder),
        ] as const,
    ),
    ...aborts.map(
      (a) =>
        [
          `work_order_aborts:${a.id}`,
          formatDocNumber("WOR", a.workOrder),
        ] as const,
    ),
    ...programChanges.map(
      (c) =>
        [
          `design_program_changes:${c.id}`,
          designProgramChangeLabel(c),
        ] as const,
    ),
    ...cancelRequests.map(
      (c) =>
        [
          `order_acceptance_cancel_requests:${c.id}`,
          formatDocNumber("ORD", c.acceptance),
        ] as const,
    ),
  ]);

  return requests.map((r) => {
    const step = stepFromSnapshot(r.flowSnapshot, r.stepNo);
    const mode = r.mode as "ANY" | "ALL";
    return {
      id: r.id,
      targetType: r.targetType,
      // target_id は法人コード付きの参照（`CKK/ORD-…`）。リンクには id の姿
      // （`CKK~ORD-…`）で渡し、表示は番号だけにする。
      targetId: docDisplayId(r.targetType, r.targetId),
      targetDisplay:
        r.targetType === "work_orders"
          ? (woDocNumbers.get(r.targetId) ?? `#${r.targetId}`)
          : (parentDocNumbers.get(`${r.targetType}:${r.targetId}`) ??
            docDisplayNumber(r.targetType, r.targetId)),
      stepNo: r.stepNo,
      stepCount: r.stepCount,
      stepLabel: step
        ? localized(step.name)
        : tr("approvals.engine.stepOrdinal", { n: r.stepNo }),
      mode,
      approvedCount:
        mode === "ALL"
          ? r.approvers.filter((a) => a.actedAt != null).length
          : 0,
      requiredCount: mode === "ALL" ? r.approvers.length : 0,
      requestedBy: r.requestedByUser?.displayName ?? tr("common.system"),
      requestedAt: r.requestedAt.toISOString(),
      notes: r.notes,
      canReadTarget:
        !isApprovalTargetType(r.targetType) || readable.has(r.targetType),
    };
  });
}
