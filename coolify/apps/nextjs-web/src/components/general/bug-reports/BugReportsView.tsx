"use client";

/**
 * バグ報告（GB11）— 自分が送った報告の記録と、管理者向けの GitHub 連携設定。
 *
 * 一覧は**読むだけ**。状態・やり取り・クローズは GitHub の Issue が正なので、
 * アプリでは編集も削除もさせず、状態の写しも持たない（食い違うため）。
 * 行から Issue を開く（閲覧用の GitHub アカウントで見る想定）。
 */

import { Alert, Anchor, Badge, Group, Stack, Text } from "@mantine/core";
import { IconBrandGithub, IconBug } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { MyBugReport } from "@/app/(dashboard)/general/bug-reports/data";
import { useFormat } from "@/components/layout/PreferencesProvider";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  BUG_REPORT_LEVEL_COLOR,
  BUG_REPORT_LEVELS,
  bugReportKindLabel,
  bugReportLevelLabel,
} from "@/lib/bug-report-kind";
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

/** GitHub から戻ってきたときの結果。鍵は列挙して書く（実行時に組み立てない）。 */
function GithubResultAlert({ result }: { result: string }) {
  const tr = useTranslations();
  const ok = result === "installed";
  const message =
    result === "installed"
      ? tr("general.bugReports.bot.resultInstalled")
      : result === "expired"
        ? tr("general.bugReports.bot.resultExpired")
        : result === "denied"
          ? tr("general.bugReports.bot.resultDenied")
          : result === "no-key"
            ? tr("general.bugReports.bot.resultNoKey")
            : tr("general.bugReports.bot.resultFailed");
  return (
    <Alert color={ok ? "green" : "red"} variant="light">
      {message}
    </Alert>
  );
}

function LevelBadge({ level }: { level: MyBugReport["level"] }) {
  const tr = useTranslations();
  if (!level) return <Text c="dimmed">—</Text>;
  return (
    <Badge color={BUG_REPORT_LEVEL_COLOR[level]} variant="light">
      {bugReportLevelLabel(tr, level)}
    </Badge>
  );
}

export function BugReportsView({
  reports,
  settings,
  defaultAppName,
  githubResult,
}: {
  reports: MyBugReport[];
  defaultAppName: string;
  /** GitHub から戻ってきたときの結果（?github=…） */
  githubResult: string | null;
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
      key: "level",
      header: tr("general.bugReports.level"),
      width: 90,
      sortable: true,
      // 緊急 → 低 の順に並ぶよう、定義順の番号で比べる
      sortValue: (r) =>
        r.level ? BUG_REPORT_LEVELS.indexOf(r.level) : BUG_REPORT_LEVELS.length,
      render: (r) => <LevelBadge level={r.level} />,
    },
    {
      key: "category",
      header: tr("general.bugReports.category"),
      width: 240,
      render: (r) => (
        <Text size="sm">
          {r.category ? bugReportKindLabel(tr, r.category, r.subcategory) : "—"}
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
      {settings && githubResult && <GithubResultAlert result={githubResult} />}
      {settings && (
        <BugReportGithubSettings
          defaultAppName={defaultAppName}
          initial={settings}
        />
      )}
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
                <Group gap="xs" wrap="nowrap">
                  <LevelBadge level={r.level} />
                  <Text c="dimmed" className="tabular-nums" size="xs">
                    {fmt.dateTime(r.sentAt)}
                  </Text>
                </Group>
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
