"use server";

/**
 * Server Actions — 取引先 × 書類種別の送付方法（MB11「書類の送付」タブ）。
 * _specs/feature/06-document-dispatch.md §2。規則は
 * lib/document-dispatch-core.ts validateDispatchSetting（画面と同じもの）。
 *
 * 権限は取引先マスタの UPDATE — 送り先・送り方は取引先の属性。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import {
  DISPATCH_METHODS,
  EMAIL_MODES,
  normalizeEmailList,
  validateDispatchSetting,
} from "@/lib/document-dispatch-core";
import { PORTAL_DOCUMENT_TYPES } from "@/lib/portal-documents-core";
import { maskEmail } from "@/lib/portal-mail-core";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const settingSchema = z.object({
  methods: z.array(z.enum(DISPATCH_METHODS)).max(4),
  emailMode: z.enum(EMAIL_MODES).nullable(),
  emailTo: z.array(z.string().max(254)).max(20),
  emailCc: z.array(z.string().max(254)).max(20),
  mailOpenTracking: z.boolean(),
});
export type DispatchSettingInput = z.infer<typeof settingSchema>;

/**
 * 1 つの書類種別の設定を保存する。`input = null` で設定を消す（親の取引先の
 * 設定、無ければ従来の振る舞いに戻る）。
 */
export async function saveDispatchSetting(
  bpId: string,
  resourceType: string,
  input: DispatchSettingInput | null,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const authz = await checkPermission("master", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const id = z.string().uuid().safeParse(bpId);
  const type = z.enum(PORTAL_DOCUMENT_TYPES).safeParse(resourceType);
  if (!id.success || !type.success) {
    return actionError(tr("common.invalidInput"));
  }
  try {
    const before = await prisma.bpDocumentDispatchSetting.findUnique({
      where: { bpId_resourceType: { bpId: id.data, resourceType: type.data } },
    });
    if (input == null) {
      if (before) {
        await prisma.bpDocumentDispatchSetting.delete({
          where: {
            bpId_resourceType: { bpId: id.data, resourceType: type.data },
          },
        });
        await recordAudit({
          action: "DELETE",
          tableName: "bp_document_dispatch_settings",
          recordId: `${id.data}:${type.data}`,
          before: { methods: before.methods, emailMode: before.emailMode },
        });
      }
      revalidatePath(`/master/business-partners/${id.data}`);
      return actionOk(null);
    }
    const parsed = settingSchema.safeParse(input);
    if (!parsed.success) return actionError(tr("common.invalidInput"));
    const v = parsed.data;
    const methods = DISPATCH_METHODS.filter((m) => v.methods.includes(m));
    const emailMode = methods.includes("EMAIL") ? v.emailMode : null;
    const issue = validateDispatchSetting({
      methods,
      emailMode,
      emailTo: v.emailTo,
      emailCc: v.emailCc,
    });
    if (issue) return actionError(tr(`dispatch.settingIssue.${issue}`));
    const data = {
      methods,
      emailMode,
      emailTo: emailMode ? normalizeEmailList(v.emailTo).emails : [],
      emailCc: emailMode ? normalizeEmailList(v.emailCc).emails : [],
      mailOpenTracking: v.mailOpenTracking,
      updatedBy: authz.userId,
    };
    await prisma.bpDocumentDispatchSetting.upsert({
      where: { bpId_resourceType: { bpId: id.data, resourceType: type.data } },
      create: { bpId: id.data, resourceType: type.data, ...data },
      update: data,
      select: { bpId: true },
    });
    // アドレスは監査にもマスクして残す（取引先の個人データ）。
    await recordAudit({
      action: before ? "UPDATE" : "CREATE",
      tableName: "bp_document_dispatch_settings",
      recordId: `${id.data}:${type.data}`,
      before: before
        ? {
            methods: before.methods,
            emailMode: before.emailMode,
            emailTo: before.emailTo.map(maskEmail),
            emailCc: before.emailCc.map(maskEmail),
          }
        : undefined,
      after: {
        methods: data.methods,
        emailMode: data.emailMode,
        emailTo: data.emailTo.map(maskEmail),
        emailCc: data.emailCc.map(maskEmail),
        mailOpenTracking: data.mailOpenTracking,
      },
    });
    revalidatePath(`/master/business-partners/${id.data}`);
    return actionOk(null);
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("dispatch.saveFailed"), tr));
  }
}
