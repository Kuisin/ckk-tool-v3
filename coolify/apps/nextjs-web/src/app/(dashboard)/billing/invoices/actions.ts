"use server";

/**
 * Server Actions — 請求書 (app.invoices, BI11).
 *
 * 請求書の作成は締日処理 (closings/actions.ts) / 手動請求 (new/actions.ts) が
 * 担うため、ここはステータス遷移 + 承認 + 一括操作のみ:
 *   DRAFT →(発行 issueInvoice)→ ISSUED →(送付 markSent)→ SENT
 *   →(入金 markPaid)→ PAID。
 * 遷移は status を where に含めた updateMany で原子的にガードする。
 *
 * **承認は 2 か所**（§9 更新。delivery_orders と同じ規約 — 対象種別を
 * 操作ごとに分ける）:
 *   `invoices`         — **追加費用ありの請求書だけ**、発行前に承認が要る。
 *                        承認は発行を「できるようにする」だけで、発行そのもの
 *                        は利用者が issueInvoice を押す（自動発行しない）。
 *   `invoice_payments` — 入金前承認。承認完了が**そのまま入金済みへ**進める
 *                        （work_order_flow_changes と同じ「承認で適用」の形）。
 * どちらも **承認設定 (CA11) に段が 1 つも無ければ素通し**（既存の規約）。
 *
 * 会計連携 CSV エクスポート（accountingExportedAt の記録）は app/api/export/accounting。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { hasManualCharge } from "@/components/billing/invoices/model";
import { reverseAccountingDocumentCore } from "@/lib/accounting-documents";
import {
  actOnCurrentStep,
  approvalNeed,
  startApprovalFlow,
} from "@/lib/approvals";
import { getCurrentActorId, recordAudit } from "@/lib/audit";
import { checkApprovalDocAccess, checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { type DocKey, parseDocKey } from "@/lib/doc-number";
import {
  issueBlockReason,
  onIssued,
  planDispatch,
} from "@/lib/document-dispatch";
import { canMarkSentManually } from "@/lib/document-dispatch-core";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const BASE_PATH = "/billing/invoices";

function revalidate(number: string) {
  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${number}`);
}

type Tr = Awaited<ReturnType<typeof getTranslations>>;

/** 発行 / 入金の結果。`requested` = 発行・入金は起きず承認依頼だけ作った。 */
export interface IssueOrPaidResult {
  requested: boolean;
}

/**
 * 発行前承認のゲート — **追加費用ありの下書きだけ**通る。
 *
 * 戻り値 `null` = そのまま発行してよい。`ActionResult` を返したら
 * `issueInvoice` はそれをそのまま返して発行を止める。**依頼を作れたのは
 * 失敗ではない** — `actionOk({ requested: true })` で返し、呼び出し側が
 * 「発行しました」と「承認を依頼しました」を取り違えないようにする。
 */
async function guardIssueApproval(
  number: string,
  key: DocKey,
  row: {
    status: string;
    approvalStatus: string;
    items: {
      deliveryOrderId: string | null;
      chargeItemId: number | null;
    }[];
  },
  actorId: string,
  tr: Tr,
): Promise<ActionResult<IssueOrPaidResult> | null> {
  if (row.status !== "DRAFT") return null;
  const manual = hasManualCharge(
    row.items.map((it) => ({
      isManualCharge: it.deliveryOrderId == null && it.chargeItemId != null,
    })),
  );
  if (!manual) return null;
  if (row.approvalStatus === "APPROVED") return null;
  if (row.approvalStatus === "PENDING") {
    return actionError(tr("billing.invoicesActions.awaitingIssueApproval"));
  }
  // 承認設定で OFF（または段なしの従来の素通し）なら承認なしで発行できる。
  const need = await approvalNeed("invoices");
  if (need.kind === "skip") return null;
  if (need.kind === "blocked") return actionError(need.error);

  const started = await startApprovalFlow({
    targetType: "invoices",
    targetId: number,
  });
  if (!started.ok) {
    return actionError(
      started.error ?? tr("billing.invoicesActions.approvalRequestFailed"),
    );
  }
  await prisma.invoice.updateMany({
    where: { docRef: key.docRef, status: "DRAFT" },
    data: {
      approvalStatus: "PENDING",
      requestedAt: new Date(),
      requestedBy: actorId,
      rejectedAt: null,
      rejectedBy: null,
      rejectReason: null,
    },
  });
  await recordAudit({
    action: "UPDATE",
    tableName: "invoices",
    recordId: number,
    before: { approvalStatus: row.approvalStatus },
    after: { approvalStatus: "PENDING" },
  });
  revalidate(number);
  return actionOk({ requested: true });
}

/** 発行 (DRAFT → ISSUED + issuedAt=now)。追加費用ありは発行前承認が要る。 */
export async function issueInvoice(
  number: string,
): Promise<ActionResult<IssueOrPaidResult>> {
  const tr = await getTranslations();
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const authz = await checkPermission("invoice", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  try {
    const row = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: {
        status: true,
        approvalStatus: true,
        items: {
          select: { deliveryOrderId: true, chargeItemId: true },
        },
      },
    });
    if (!row) {
      return actionError(tr("billing.invoicesActions.onlyDraftCanIssue"));
    }
    // メールが「発行時に必須」なのに送れない取引先は発行させない
    // （lib/document-dispatch-core.ts issueMailPolicy）。承認依頼より先に見る —
    // 承認を通しても発行できないので、依頼を作らせない。
    const blocked = await issueBlockReason("invoices", key.docRef);
    if (blocked) return actionError(tr(blocked));
    const gate = await guardIssueApproval(number, key, row, authz.userId, tr);
    if (gate) return gate;

    const updated = await prisma.invoice.updateMany({
      where: { docRef: key.docRef, status: "DRAFT" },
      data: { status: "ISSUED", issuedAt: new Date() },
    });
    if (updated.count === 0) {
      return actionError(tr("billing.invoicesActions.onlyDraftCanIssue"));
    }
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { status: "DRAFT" },
      after: { status: "ISSUED" },
    });
    // ポータルに出たら PORTAL は済み。必要な方法がすべて済めば送付済みへ。
    await onIssued("invoices", key.docRef, authz.userId);
    revalidate(number);
    return actionOk({ requested: false });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("billing.invoicesActions.issueFailed"), tr),
    );
  }
}

/** 送付済み (ISSUED → SENT + sentAt=now)。承認は関わらない。 */
export async function markSent(number: string): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const authz = await checkPermission("invoice", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  try {
    // メールが強制されている取引先は、メールが送れたときだけ送付済みになる。
    const plan = await planDispatch("invoices", key.docRef);
    if (plan && !canMarkSentManually(plan.setting, plan.env)) {
      return actionError(tr("dispatch.block.emailRequired"));
    }
    const updated = await prisma.invoice.updateMany({
      where: { docRef: key.docRef, status: "ISSUED" },
      data: { status: "SENT", sentAt: new Date() },
    });
    if (updated.count === 0) {
      return actionError(tr("billing.invoicesActions.onlyIssuedCanMarkSent"));
    }
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { status: "ISSUED" },
      after: { status: "SENT" },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("billing.invoicesActions.markSentFailed"), tr),
    );
  }
}

/**
 * 入金済み (SENT → PAID)。**入金前承認フローが組んであれば依頼を出して
 * 止まる** — 承認が下りると（invoice_payments の approveInvoicePayment が）
 * そのまま PAID にする。段が無ければ従来どおりこの場で PAID にする。
 */
export async function markPaid(
  number: string,
): Promise<ActionResult<IssueOrPaidResult>> {
  const tr = await getTranslations();
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const authz = await checkPermission("invoice", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  try {
    const row = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: { status: true, approvalStatus: true },
    });
    if (!row || row.status !== "SENT") {
      return actionError(tr("billing.invoicesActions.onlySentCanMarkPaid"));
    }
    if (row.approvalStatus === "PENDING") {
      return actionError(tr("billing.invoicesActions.awaitingPaymentApproval"));
    }

    // 承認設定で OFF（または段なしの従来の素通し）— このままこの場で PAID にする。
    const need = await approvalNeed("invoice_payments");
    if (need.kind === "blocked") return actionError(need.error);
    if (need.kind === "skip") {
      const updated = await prisma.invoice.updateMany({
        where: { docRef: key.docRef, status: "SENT" },
        data: { status: "PAID" },
      });
      if (updated.count === 0) {
        return actionError(tr("billing.invoicesActions.onlySentCanMarkPaid"));
      }
      await recordAudit({
        action: "UPDATE",
        tableName: "invoices",
        recordId: number,
        before: { status: "SENT" },
        after: { status: "PAID" },
      });
      revalidate(number);
      return actionOk({ requested: false });
    }

    const started = await startApprovalFlow({
      targetType: "invoice_payments",
      targetId: number,
    });
    if (!started.ok) {
      return actionError(
        started.error ?? tr("billing.invoicesActions.approvalRequestFailed"),
      );
    }
    await prisma.invoice.updateMany({
      where: { docRef: key.docRef, status: "SENT" },
      data: {
        approvalStatus: "PENDING",
        requestedAt: new Date(),
        requestedBy: authz.userId,
        rejectedAt: null,
        rejectedBy: null,
        rejectReason: null,
      },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { approvalStatus: row.approvalStatus },
      after: { approvalStatus: "PENDING" },
    });
    revalidate(number);
    return actionOk({ requested: true });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("billing.invoicesActions.markPaidFailed"), tr),
    );
  }
}

// ── 発行前承認 (invoices) ────────────────────────────────────────────────────

/** 承認 — 全段通過で approvalStatus=APPROVED（発行できるようになるだけ）。 */
export async function approveInvoiceIssue(
  number: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  try {
    const prior = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: { approvalStatus: true },
    });
    if (!prior) return actionError(tr("billing.invoicesActions.invalidNumber"));
    if (prior.approvalStatus !== "PENDING") {
      return actionError(tr("common.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "invoices",
      targetId: number,
      action: "APPROVED",
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotApprove"));
    }
    if (!acted.flowCompleted) {
      revalidate(number);
      return actionOk();
    }
    await prisma.invoice.update({
      where: { docRef: key.docRef },
      data: {
        approvalStatus: "APPROVED",
        approvedAt: new Date(),
        approvedBy: authz.userId,
      },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { approvalStatus: "PENDING" },
      after: { approvalStatus: "APPROVED" },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

/** 差し戻し（理由必須）— 下書きのままなので、費用を直して出し直せる。 */
export async function rejectInvoiceIssue(
  number: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const trimmed = reason.trim();
  if (!trimmed) return actionError(tr("common.enterAReasonForSendingIt"));
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  try {
    const prior = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: { approvalStatus: true },
    });
    if (!prior) return actionError(tr("billing.invoicesActions.invalidNumber"));
    if (prior.approvalStatus !== "PENDING") {
      return actionError(tr("common.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "invoices",
      targetId: number,
      action: "REJECTED",
      comment: trimmed,
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotApprove"));
    }
    await prisma.invoice.update({
      where: { docRef: key.docRef },
      data: {
        approvalStatus: "REJECTED",
        rejectedAt: new Date(),
        rejectedBy: authz.userId,
        rejectReason: trimmed,
      },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { approvalStatus: "PENDING" },
      after: { approvalStatus: "REJECTED", rejectReason: trimmed },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

// ── 入金前承認 (invoice_payments) ────────────────────────────────────────────

/** 承認 — 全段通過で**そのまま入金済みへ**進める（work_order_flow_changes と同じ形）。 */
export async function approveInvoicePayment(
  number: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  try {
    const prior = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: { status: true, approvalStatus: true },
    });
    if (!prior) return actionError(tr("billing.invoicesActions.invalidNumber"));
    if (prior.approvalStatus !== "PENDING") {
      return actionError(tr("common.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "invoice_payments",
      targetId: number,
      action: "APPROVED",
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotApprove"));
    }
    if (!acted.flowCompleted) {
      revalidate(number);
      return actionOk();
    }
    // 最終承認 = 入金済み。途中承認では status を動かさない。
    const updated = await prisma.invoice.updateMany({
      where: { docRef: key.docRef, status: "SENT" },
      data: {
        status: "PAID",
        approvalStatus: "APPROVED",
        approvedAt: new Date(),
        approvedBy: authz.userId,
      },
    });
    if (updated.count === 0) {
      return actionError(tr("billing.invoicesActions.onlySentCanMarkPaid"));
    }
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { status: "SENT", approvalStatus: "PENDING" },
      after: { status: "PAID", approvalStatus: "APPROVED" },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

/** 差し戻し（理由必須）— 送付済みのまま残り、再度「入金」から出し直せる。 */
export async function rejectInvoicePayment(
  number: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const trimmed = reason.trim();
  if (!trimmed) return actionError(tr("common.enterAReasonForSendingIt"));
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  try {
    const prior = await prisma.invoice.findUnique({
      where: { docRef: key.docRef },
      select: { approvalStatus: true },
    });
    if (!prior) return actionError(tr("billing.invoicesActions.invalidNumber"));
    if (prior.approvalStatus !== "PENDING") {
      return actionError(tr("common.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "invoice_payments",
      targetId: number,
      action: "REJECTED",
      comment: trimmed,
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotApprove"));
    }
    await prisma.invoice.update({
      where: { docRef: key.docRef },
      data: {
        approvalStatus: "REJECTED",
        rejectedAt: new Date(),
        rejectedBy: authz.userId,
        rejectReason: trimmed,
      },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "invoices",
      recordId: number,
      before: { approvalStatus: "PENDING" },
      after: { approvalStatus: "REJECTED", rejectReason: trimmed },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

// ── 承認・差し戻し（発行前 / 入金前を状態から自動判定して呼び分け） ───────────

/** その請求書がいま通っている承認の種別（依頼中でなければ null）。 */
function approvalTypeFor(
  status: string,
): "invoices" | "invoice_payments" | null {
  if (status === "DRAFT") return "invoices";
  if (status === "SENT") return "invoice_payments";
  return null;
}

/**
 * 承認（単一） — 請求書の現在の状態から発行前 / 入金前を判断して振り分ける。
 * 一覧の一括承認・詳細画面のボタンのどちらもこれを通る。
 */
export async function approveInvoiceApproval(
  number: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  // 実際の承認可否は approveInvoiceIssue / approveInvoicePayment が
  // checkApprovalDocAccess でもう一度判定する（種別まで決めないとどちらを
  // 呼ぶか分からないため）。ここでの門は、Server Action を単体で叩かれた
  // ときに未認可のまま先の findUnique まで進ませないための入口ゲート。
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const row = await prisma.invoice.findUnique({
    where: { docRef: key.docRef },
    select: { status: true },
  });
  if (!row) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const type = approvalTypeFor(row.status);
  if (!type) return actionError(tr("common.notPendingApproval"));
  return type === "invoices"
    ? approveInvoiceIssue(number)
    : approveInvoicePayment(number);
}

/** 差し戻し（単一） — approveInvoiceApproval と同じ振り分け。 */
export async function rejectInvoiceApproval(
  number: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  // 入口ゲート（上の approveInvoiceApproval と同じ理由）。
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  const key = parseDocKey(number, "INV");
  if (!key) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const row = await prisma.invoice.findUnique({
    where: { docRef: key.docRef },
    select: { status: true },
  });
  if (!row) return actionError(tr("billing.invoicesActions.invalidNumber"));
  const type = approvalTypeFor(row.status);
  if (!type) return actionError(tr("common.notPendingApproval"));
  return type === "invoices"
    ? rejectInvoiceIssue(number, reason)
    : rejectInvoicePayment(number, reason);
}

// ── 一括操作（一覧の DataTable bulkActions から） ────────────────────────────

export interface BulkInvoiceResult {
  done: string[];
  failures: { number: string; error: string }[];
}

/**
 * 選んだ請求書をまとめて処理する共通の形。**1 件ずつ独立に処理する**
 * （closings/actions.ts processClosings と同じ規約）— 1 通の失敗で他社の
 * 請求書を止めない。中身は単数形の関数を呼ぶだけにして、1 件ずつ押したときと
 * 結果が変わらないようにする。
 */
async function runBulk<T>(
  numbers: string[],
  fn: (number: string) => Promise<ActionResult<T>>,
): Promise<ActionResult<BulkInvoiceResult>> {
  const tr = await getTranslations();
  if (numbers.length === 0) return actionError(tr("common.noTargetSelected"));
  const done: string[] = [];
  const failures: BulkInvoiceResult["failures"] = [];
  for (const number of numbers) {
    const result = await fn(number);
    if (result.ok) done.push(number);
    else failures.push({ number, error: result.error });
  }
  return actionOk({ done, failures });
}

/**
 * 一括発行。**追加費用ありで未承認の請求書は 1 件ずつ押したときと同じ理由で
 * 失敗する**（承認が要る書類を一括からわざと外さない — 何が止まったかを
 * 失敗一覧に出す）。
 */
export async function issueInvoices(
  numbers: string[],
): Promise<ActionResult<BulkInvoiceResult>> {
  const authz = await checkPermission("invoice", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  return runBulk(numbers, issueInvoice);
}

/** 一括「入金」— 段が無ければ即入金済み、あれば依頼を出す（markPaid と同じ）。 */
export async function requestInvoicePayments(
  numbers: string[],
): Promise<ActionResult<BulkInvoiceResult>> {
  const authz = await checkPermission("invoice", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  return runBulk(numbers, markPaid);
}

/** 一括承認 — 各行の状態（発行前 / 入金前）に応じて振り分ける。 */
export async function approveInvoices(
  numbers: string[],
): Promise<ActionResult<BulkInvoiceResult>> {
  // 入口ゲート — 行ごとの実際の可否は approveInvoiceApproval が再判定する。
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  return runBulk(numbers, approveInvoiceApproval);
}

/** 一括差し戻し（理由は全件共通）。 */
export async function rejectInvoices(
  numbers: string[],
  reason: string,
): Promise<ActionResult<BulkInvoiceResult>> {
  const authz = await checkApprovalDocAccess("invoice");
  if (!authz.ok) return actionError(authz.error);
  return runBulk(numbers, (n) => rejectInvoiceApproval(n, reason));
}

/**
 * 会計文書の反対仕訳 — 転記済み（POSTED）の会計文書を、貸借を入れ替えた
 * 新しい文書で相殺する。元の文書自体は書き換えない（`REVERSED` に変わる
 * だけ）— 訂正はここではなく、マスタを直したあとの再エクスポート（新しい
 * 転記）で行う。転記（会計連携 CSV エクスポート）と同じ権限で兼用する
 * （「誰が会計へ渡すものに触れるか」という同じ関心事のため）。
 */
export async function reverseAccountingDocument(
  documentNumber: string,
  reason: string,
): Promise<ActionResult<{ documentNumber: string }>> {
  const authz = await checkPermission("billing_closing", "EXPORT");
  if (!authz.ok) return actionError(authz.error);
  const actorId = await getCurrentActorId();
  const result = await reverseAccountingDocumentCore(
    documentNumber,
    reason,
    actorId,
  );
  if (result.ok) {
    revalidatePath(BASE_PATH);
    revalidatePath("/integration/accounting/documents");
  }
  return result;
}
