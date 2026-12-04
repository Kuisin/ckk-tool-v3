"use server";

/**
 * Server Action — XP11「送付分析」（_specs/feature/06-document-dispatch.md §5）。
 * 集計は lib/dispatch-analytics(-core).ts。読むのは取引先ポータルの管理の READ。
 */

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { checkPermission } from "@/lib/authz";
import {
  type DispatchAnalyticsResult,
  loadDispatchAnalytics,
} from "@/lib/dispatch-analytics";
import { PORTAL_DOCUMENT_TYPES } from "@/lib/portal-documents-core";
import { type ActionResult, actionError, actionOk } from "@/lib/server-action";

const filterSchema = z.object({
  type: z.enum(PORTAL_DOCUMENT_TYPES).nullable(),
  bpId: z.string().uuid().nullable(),
  days: z.union([z.literal(30), z.literal(90), z.literal(365)]),
});
export type DispatchAnalyticsFilterInput = z.infer<typeof filterSchema>;

export async function fetchDispatchAnalytics(
  input: DispatchAnalyticsFilterInput,
): Promise<ActionResult<DispatchAnalyticsResult>> {
  const tr = await getTranslations();
  const authz = await checkPermission("portal_admin", "READ");
  if (!authz.ok) return actionError(authz.error);
  const parsed = filterSchema.safeParse(input);
  if (!parsed.success) return actionError(tr("common.invalidInput"));
  return actionOk(await loadDispatchAnalytics(parsed.data));
}
