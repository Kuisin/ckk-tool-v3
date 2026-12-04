"use server";

/**
 * Server Actions — 書類の送付（4 書類共通。_specs/feature/06-document-dispatch.md §2）。
 *
 * 発行ダイアログの「送付」欄と、詳細画面の「送付」から使う。決まりは
 * lib/document-dispatch-core.ts、DB とメールは lib/document-dispatch.ts。
 * どれもその書類の UPDATE 権限が要る（送ること = 書類を社外へ出すこと）。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import {
  applyInvoiceSent,
  type DispatchTimeline,
  loadDispatchTimeline,
  type MailSendResult,
  planDispatch,
  recordDispatch,
  sendDocumentMail,
} from "@/lib/document-dispatch";
import {
  canMarkSentManually,
  type DispatchMethod,
  type MailBlock,
  methodBlock,
  requiredMethods,
} from "@/lib/document-dispatch-core";
import {
  isPortalVisibleStatus,
  PORTAL_DOCUMENT_DETAIL,
  PORTAL_DOCUMENT_PERMISSION,
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "@/lib/portal-documents-core";
import { isMailAllowlisted } from "@/lib/portal-mail-core";
import { type ActionResult, actionError, actionOk } from "@/lib/server-action";

const typeSchema = z.enum(PORTAL_DOCUMENT_TYPES);
const numberSchema = z.string().trim().min(3).max(80);

/** 詳細画面のパス（再描画用）。 */
const DETAIL_PATH = Object.fromEntries(
  PORTAL_DOCUMENT_TYPES.map((t) => [t, PORTAL_DOCUMENT_DETAIL[t].path]),
) as Record<PortalDocumentType, string>;

export interface DispatchMethodView {
  method: DispatchMethod;
  /** 済んだ日時（ISO）。未了は null。 */
  doneAt: string | null;
  /** 送付済みに必要か。 */
  required: boolean;
  /** この環境で行えない理由。 */
  blocked: "portalDisabled" | "mailerNotConfigured" | null;
}

export interface DispatchPreview {
  methods: DispatchMethodView[];
  mail: {
    show: boolean;
    checked: boolean;
    locked: boolean;
    blocked: MailBlock | null;
    blockIssue: boolean;
    mode: string | null;
    /** allowed = false: 送信先の許可リストに無く、この環境では送られない。 */
    recipients: {
      email: string;
      name: string;
      cc: boolean;
      allowed: boolean;
    }[];
  };
  /** 取引先の設定が無く従来の振る舞いで補っているか。 */
  legacy: boolean;
  hasPortalAccount: boolean;
  outstanding: DispatchMethod[];
  canMarkSentManually: boolean;
  /** 社外に見せてよい状態か（下書きなどでは送れない）。 */
  visible: boolean;
}

async function gate(
  type: string,
  number: string,
  action: "READ" | "UPDATE",
): Promise<
  | { ok: true; type: PortalDocumentType; number: string; userId: string }
  | { ok: false; error: string }
> {
  const tr = await getTranslations();
  const t = typeSchema.safeParse(type);
  const n = numberSchema.safeParse(number);
  if (!t.success || !n.success) {
    return { ok: false, error: tr("common.invalidInput") };
  }
  const authz = await checkPermission(
    PORTAL_DOCUMENT_PERMISSION[t.data],
    action,
  );
  if (!authz.ok) return { ok: false, error: authz.error };
  return { ok: true, type: t.data, number: n.data, userId: authz.userId };
}

/** 送付欄の材料（発行ダイアログ・送付ダイアログ）。 */
export async function previewDispatch(
  type: string,
  number: string,
): Promise<ActionResult<DispatchPreview>> {
  const tr = await getTranslations();
  const g = await gate(type, number, "READ");
  if (!g.ok) return actionError(g.error);
  const plan = await planDispatch(g.type, g.number);
  if (!plan) return actionError(tr("common.targetRecordNotFound"));
  const required = new Set(requiredMethods(plan.setting, plan.env));
  return actionOk({
    methods: plan.setting.methods.map((m) => ({
      method: m,
      doneAt: plan.done.get(m)?.doneAt.toISOString() ?? null,
      required: required.has(m),
      blocked: methodBlock(m, plan.env),
    })),
    mail: {
      ...plan.mail,
      mode: plan.setting.emailMode,
      recipients: plan.recipients.map((r) => ({
        email: r.email,
        name: r.displayName,
        cc: r.cc,
        allowed: isMailAllowlisted(r.email, process.env.PORTAL_MAIL_ALLOWLIST),
      })),
    },
    legacy: plan.setting.legacy,
    hasPortalAccount: plan.hasPortalAccount,
    outstanding: plan.outstanding,
    canMarkSentManually: canMarkSentManually(plan.setting, plan.env),
    visible: isPortalVisibleStatus(g.type, plan.status),
  });
}

export interface SendDocumentEmailResult {
  results: MailSendResult[];
  emailDone: boolean;
}

/** 書類を取引先へメールで送る（宛先ごとに本人確認つきのリンク）。 */
export async function sendDocumentEmail(
  type: string,
  number: string,
): Promise<ActionResult<SendDocumentEmailResult>> {
  const tr = await getTranslations();
  const g = await gate(type, number, "UPDATE");
  if (!g.ok) return actionError(g.error);
  const out = await sendDocumentMail(g.type, g.number, g.userId);
  if (!out.ok) return actionError(tr(`dispatch.block.${out.reason}`));
  revalidatePath(`${DETAIL_PATH[g.type]}/${g.number}`);
  revalidatePath(DETAIL_PATH[g.type]);
  return actionOk({ results: out.results, emailDone: out.emailDone });
}

const manualMethod = z.enum(["POST", "FAX"]);

/**
 * 郵送・FAX を「済み」にする（人が送ったことを記録する）。請求書は必要な
 * 方法がすべて済めば送付済みへ進む。
 */
export async function markDispatched(
  type: string,
  number: string,
  method: string,
): Promise<ActionResult<{ sent: boolean }>> {
  const tr = await getTranslations();
  const g = await gate(type, number, "UPDATE");
  if (!g.ok) return actionError(g.error);
  const m = manualMethod.safeParse(method);
  if (!m.success) return actionError(tr("common.invalidInput"));
  const plan = await planDispatch(g.type, g.number);
  if (!plan) return actionError(tr("common.targetRecordNotFound"));
  if (!isPortalVisibleStatus(g.type, plan.status)) {
    return actionError(tr("dispatch.block.notVisible"));
  }
  if (!plan.setting.methods.includes(m.data)) {
    return actionError(tr("dispatch.block.notSelected"));
  }
  await recordDispatch(g.type, plan.docRef, m.data, g.userId);
  await recordAudit({
    action: "UPDATE",
    tableName: g.type,
    recordId: plan.number,
    after: { dispatched: m.data },
  });
  const sent =
    g.type === "invoices"
      ? await applyInvoiceSent(plan.docRef, plan.number)
      : false;
  revalidatePath(`${DETAIL_PATH[g.type]}/${g.number}`);
  revalidatePath(DETAIL_PATH[g.type]);
  return actionOk({ sent });
}

/** 書類の送付状況（メール 1 通ごとの記録と、社外での出来事）。 */
export async function listDispatchTimeline(
  type: string,
  number: string,
): Promise<ActionResult<DispatchTimeline>> {
  const tr = await getTranslations();
  const g = await gate(type, number, "READ");
  if (!g.ok) return actionError(g.error);
  const t = await loadDispatchTimeline(g.type, g.number);
  if (!t) return actionError(tr("common.targetRecordNotFound"));
  return actionOk(t);
}
