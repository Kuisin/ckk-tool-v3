/**
 * XP11 取引先ポータル — アカウント一覧。
 *
 * ZU11（ユーザー）とは別アプリ。あちらの主体は社員（app.users）で、
 * ここは社外の人（app.portal_accounts）。混ぜると一覧が主体混在の表になる。
 *
 * メールアドレスは既定でマスクして出す（社外の個人データ）。
 */

import { Stack } from "@mantine/core";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DispatchAnalyticsPanel } from "@/components/settings/portal/DispatchAnalyticsPanel";
import { DisplaySettingsPanel } from "@/components/settings/portal/DisplaySettingsPanel";
import { LinkTermPanel } from "@/components/settings/portal/LinkTermPanel";
import { PortalAccountsTable } from "@/components/settings/portal/PortalAccountsTable";
import { PortalAdminTabs } from "@/components/settings/portal/PortalAdminTabs";
import { PortalLinksPanel } from "@/components/settings/portal/PortalLinksPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { checkPermission } from "@/lib/authz";
import { requireAppRead } from "@/lib/authz-page";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import { listPortalAccounts, listPortalBpOptions } from "@/lib/portal-admin";
import { loadDisplayDefaults } from "@/lib/portal-display";
import { loadLinkTermDefaults } from "@/lib/portal-link-terms";
import { listPortalLinks } from "@/lib/portal-links";
import { peekElevations } from "@/lib/privileged-access";

export const dynamic = "force-dynamic";

export default async function PortalAdminPage() {
  const tr = await getTranslations();
  const denied = await requireAppRead("portal-admin");
  if (denied) return denied;
  // 機能そのものが無効な環境では画面ごと出さない（AppAvailabilityGuard は
  // クライアント表示の速路なので、サーバー側でも見る）。
  if (!isDevFeatureEnabled("portal")) notFound();

  const [
    accounts,
    bpOptions,
    links,
    elevations,
    linkTerms,
    canEditTerms,
    display,
  ] = await Promise.all([
    listPortalAccounts(),
    listPortalBpOptions(),
    // アカウントを問わず全件（見積書メールなど、アカウントに紐づかないリンクの
    // 唯一の失効口）。
    listPortalLinks({}),
    // **peek** — 画面を開いただけで持ち時間を動かさない（ボタンの活性を描くだけ）。
    peekElevations([
      "portal_admin.activate_account",
      "portal_admin.issue_backup_codes",
    ]),
    loadLinkTermDefaults(),
    checkPermission("portal_admin", "UPDATE"),
    loadDisplayDefaults(),
  ]);

  return (
    <Stack gap="md">
      <PageHeader
        breadcrumbs={[tr("common.system"), tr("common.partnerPortal")]}
        title={tr("common.partnerPortal")}
      />
      <PortalAdminTabs
        panels={{
          accounts: (
            <PortalAccountsTable
              accounts={accounts}
              bpOptions={bpOptions}
              canActivate={elevations["portal_admin.activate_account"]?.allowed}
              canIssueBackup={
                elevations["portal_admin.issue_backup_codes"]?.allowed
              }
            />
          ),
          links: (
            <PortalLinksPanel
              links={links.map((l) => ({
                ...l,
                expiresAt: l.expiresAt.toISOString(),
                revokedAt: l.revokedAt?.toISOString() ?? null,
                lastUsedAt: l.lastUsedAt?.toISOString() ?? null,
                createdAt: l.createdAt.toISOString(),
              }))}
            />
          ),
          analytics: <DispatchAnalyticsPanel />,
          settings: (
            <Stack gap="xl">
              <LinkTermPanel
                byType={linkTerms.byType}
                canEdit={canEditTerms.ok}
                global={linkTerms.global}
                kind="defaults"
              />
              <DisplaySettingsPanel
                byType={display.byType}
                canEdit={canEditTerms.ok}
                global={{
                  showStatus: display.global.showStatus ?? false,
                  numberDisplay: display.global.numberDisplay ?? "INTERNAL",
                }}
                kind="defaults"
              />
            </Stack>
          ),
        }}
      />
    </Stack>
  );
}
