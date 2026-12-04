import { notFound } from "next/navigation";
import { BpDetail } from "@/components/master/business-partners/BpDetail";
import type { DisplaySettingsPanelProps } from "@/components/settings/portal/DisplaySettingsPanel";
import type { LinkTermPanelProps } from "@/components/settings/portal/LinkTermPanel";
import { fetchAuditEntries } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { requireAppRead } from "@/lib/authz-page";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import { loadPartnerDispatchSettings } from "@/lib/document-dispatch-settings";
import { loadPartnerDisplay } from "@/lib/portal-display";
import { loadPartnerLinkTerms } from "@/lib/portal-link-terms";
import { fetchBpDetail } from "../../_shared/bp-data";

export const dynamic = "force-dynamic";

/** 取引先 詳細 (MB13). */
export default async function MasterBusinessPartnersDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const denied = await requireAppRead("master-business-partners");
  if (denied) return denied;
  const { id } = await params;
  const record = await fetchBpDetail(id);
  if (!record) notFound();
  const [auditEntries, linkTerms, portalDisplay, dispatch, canEditMaster] =
    await Promise.all([
      fetchAuditEntries("business_partners", id),
      loadLinkTermsProps(id),
      loadPortalDisplayProps(id),
      loadPartnerDispatchSettings(id),
      checkPermission("master", "UPDATE"),
    ]);
  return (
    <BpDetail
      auditEntries={auditEntries}
      dispatch={{ bpId: id, canEdit: canEditMaster.ok, ...dispatch }}
      linkTerms={linkTerms}
      portalDisplay={portalDisplay}
      record={record}
    />
  );
}

/**
 * 社外アクセスの有効期限の既定（ポータルが有効な環境だけ）。閲覧は取引先の
 * READ で足り、編集は portal_admin:UPDATE。
 */
async function loadLinkTermsProps(
  bpId: string,
): Promise<LinkTermPanelProps | null> {
  if (!isDevFeatureEnabled("portal")) return null;
  const [terms, authz] = await Promise.all([
    loadPartnerLinkTerms(bpId),
    checkPermission("portal_admin", "UPDATE"),
  ]);
  return {
    kind: "partner",
    bpId,
    canEdit: authz.ok,
    own: terms.own,
    effective: terms.effective,
  };
}

/** ポータルでの書類の見せ方（ポータルが有効な環境だけ）。編集は portal_admin:UPDATE。 */
async function loadPortalDisplayProps(
  bpId: string,
): Promise<DisplaySettingsPanelProps | null> {
  if (!isDevFeatureEnabled("portal")) return null;
  const [display, authz] = await Promise.all([
    loadPartnerDisplay(bpId),
    checkPermission("portal_admin", "UPDATE"),
  ]);
  return {
    kind: "partner",
    bpId,
    canEdit: authz.ok,
    own: display.own,
    effective: display.effective,
  };
}
