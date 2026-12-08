"use client";

/**
 * バグ報告（GB11）— 自分が送った報告の記録と、管理者向けの GitHub 連携設定。
 *
 * 一覧は**読むだけ**。状態・やり取り・クローズは GitHub の Issue が正なので、
 * アプリでは編集も削除もさせず、状態の写しも持たない（食い違うため）。
 * 行から Issue を開く（閲覧用の GitHub アカウントで見る想定）。
 */

import { Anchor, Group, Stack, Text } from "@mantine/core";
import { IconBrandGithub, IconBug } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { MyBugReport } from "@/app/(dashboard)/general/bug-reports/data";
import { useFormat } from "@/components/layout/PreferencesProvider";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import type { BugReportSettingsView } from "@/lib/bug-report-settings";
import { BugReportGithubSettings } from "./BugReportGithubSettings";

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

function IssueLink({ issue }: { issue: MyBugReport["issue"] }) {
  const tr = useTranslations();
  if (!issue) {
    return (
      <Text c="dimmed" size="sm">
        {tr("general.bugReports.notFiled")}
      </Text>
    );
  }
  return (
    <Anchor
      href={issue.url}
      rel="noopener noreferrer"
      size="sm"
      target="_blank"
    >
      <Group gap={4} wrap="nowrap">
        <IconBrandGithub size={14} />#{issue.number}
      </Group>
    </Anchor>
  );
}

export function BugReportsView({
  reports,
  settings,
}: {
  reports: MyBugReport[];
  /** system:UPDATE を持つ人にだけ渡る（無ければ設定を出さない）。 */
  settings: BugReportSettingsView | null;
}) {
  const tr = useTranslations();
  const fmt = useFormat();

  const columns: Column<MyBugReport>[] = [
    {
      key: "sentAt",
      header: tr("general.bugReports.sentAt"),
      width: 160,
      sortable: true,
      sortValue: (r) => r.sentAt,
      render: (r) => (
        <Text className="tabular-nums" size="sm">
          {fmt.dateTime(r.sentAt)}
        </Text>
      ),
    },
    {
      key: "description",
      header: tr("general.bugReports.description"),
      truncate: true,
      render: (r) => <Text size="sm">{r.description}</Text>,
    },
    {
      key: "page",
      header: tr("general.bugReports.page"),
      truncate: true,
      hideable: true,
      render: (r) => (
        <Text ff="mono" size="xs">
          {pathOf(r.pageUrl)}
        </Text>
      ),
    },
    {
      key: "issue",
      header: tr("general.bugReports.issue"),
      width: 110,
      render: (r) => <IssueLink issue={r.issue} />,
    },
  ];

  return (
    <Stack gap="md">
      <PageHeader
        breadcrumbs={[tr("common.general"), tr("general.bugReports.title")]}
        title={tr("general.bugReports.title")}
      />
      {settings && <BugReportGithubSettings initial={settings} />}
      <Stack gap="xs">
        <Text c="dimmed" size="sm">
          {tr("general.bugReports.description2")}
        </Text>
        <DataTable
          columns={columns}
          data={reports}
          defaultSort={{ key: "sentAt", dir: "desc" }}
          emptyIcon={<IconBug size={20} />}
          emptyMessage={tr("general.bugReports.empty")}
          getRowId={(r) => r.id}
          renderCard={(r) => (
            <Stack gap={3}>
              <Group justify="space-between" wrap="nowrap">
                <Text c="dimmed" className="tabular-nums" size="xs">
                  {fmt.dateTime(r.sentAt)}
                </Text>
                <IssueLink issue={r.issue} />
              </Group>
              <Text lineClamp={2} size="sm">
                {r.description}
              </Text>
              <Text c="dimmed" ff="mono" size="xs" truncate>
                {pathOf(r.pageUrl)}
              </Text>
            </Stack>
          )}
        />
      </Stack>
    </Stack>
  );
}
