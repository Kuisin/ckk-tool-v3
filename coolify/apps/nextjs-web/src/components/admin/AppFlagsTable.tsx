"use client";

/**
 * AppFlagsTable — アプリ ON/OFF 管理（/settings/apps）。
 *
 * appList の全アプリ × 環境（dev / main）の有効状態を Switch で切り替える。
 * 行が無い＝有効（デフォルト ON）。切替は setAppEnabled（feature_flags upsert +
 * 監査ログ）。main を OFF にすると本番のランチャー・ホーム・操作コード検索から
 * 消え、URL 直アクセスもガードされる。
 *
 * - **main（本番）の切り替えは必ず確認を挟む** — 本番公開そのものなので、
 *   スイッチの誤タップで公開・非公開が変わらないようにする。dev は確認なし。
 * - 各環境は自分の環境の行しか読まない（app-flags.ts）。いまの環境の列に
 *   「この環境」を付け、もう一方の列が効かないことを画面上部で言う。
 */

import {
  Alert,
  Badge,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconApps,
  IconInfoCircle,
  IconLock,
  IconSearch,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import { setAppEnabled } from "@/app/(dashboard)/settings/apps/actions";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { ListShell } from "@/components/ui/shells";
import { useUrlSelectState, useUrlStringState } from "@/hooks/useUrlState";
import { useIsMobile } from "@/hooks/useViewport";
import type { AppEnv, AppFlagRow } from "@/lib/app-flags";
import { appLabelForKey, CATEGORY_COLORS, categoryLabel } from "@/lib/app-list";
import type { Locale } from "@/lib/i18n";

export function AppFlagsTable({
  rows,
  currentEnv,
}: {
  rows: AppFlagRow[];
  /** この画面が動いている環境。切り替えが効くのはこの環境の列だけ。 */
  currentEnv: AppEnv;
}) {
  const tr = useTranslations();
  const locale = useLocale() as Locale;
  // 行は key と ja のラベルしか持たないので、key から訳を引く。
  const nameOf = (r: AppFlagRow) => appLabelForKey(r.key, r.label, locale);
  const router = useRouter();
  const isMobile = useIsMobile();
  const [, startTransition] = useTransition();

  // 検索・フィルタは URL search params に保持（design.md §8.1 / ページ共有）
  const [search, setSearch] = useUrlStringState("q");
  const [category, setCategory] = useUrlSelectState("category");
  const [mainStatus, setMainStatus] = useUrlSelectState("main");
  // 楽観更新: key = `${appKey}:${env}` → 切替後の値。
  const [pending, setPending] = useState<Record<string, boolean>>({});

  const categoryOptions = [...new Set(rows.map((r) => r.category))].map(
    (c) => ({ value: c, label: categoryLabel(c, locale) }),
  );

  const reset = () => {
    setSearch(null);
    setCategory(null);
    setMainStatus(null);
  };

  const enabledValue = (row: AppFlagRow, env: AppEnv) =>
    pending[`${row.key}:${env}`] ?? row.enabled[env];

  const total = rows.length;
  const publishedCount = rows.filter((r) => enabledValue(r, "main")).length;
  const shownInDevCount = rows.filter((r) => enabledValue(r, "dev")).length;

  const filtered = rows.filter((r) => {
    const q = search.trim();
    const matchesSearch =
      !q ||
      r.label.includes(q) ||
      nameOf(r).toLowerCase().includes(q.toLowerCase()) ||
      r.operationCode.includes(q.toUpperCase());
    const matchesCategory = !category || r.category === category;
    const matchesMain =
      !mainStatus || (mainStatus === "published") === enabledValue(r, "main");
    return matchesSearch && matchesCategory && matchesMain;
  });

  const toggle = (row: AppFlagRow, env: AppEnv, enabled: boolean) => {
    setPending((p) => ({ ...p, [`${row.key}:${env}`]: enabled }));
    startTransition(async () => {
      const result = await setAppEnabled({ appKey: row.key, env, enabled });
      if (result.ok) {
        notifications.show({
          title: enabled ? tr("common.enabled2") : tr("common.disabled2"),
          message: tr("admin.appFlagsTable.labelWasSetToV2In", {
            label: nameOf(row),
            env: env,
            v2: enabled
              ? tr("common.display")
              : tr("admin.appFlagsTable.hidden"),
          }),
          color: "green",
        });
        router.refresh();
      } else {
        setPending((p) => {
          const { [`${row.key}:${env}`]: _dropped, ...rest } = p;
          return rest;
        });
        notifications.show({
          title: tr("common.error2"),
          message: result.error,
          color: "red",
        });
      }
    });
  };

  /**
   * main（本番）の切り替えは確認してから。公開は青・非公開は赤のボタンで、
   * 何が起きるかと、この画面で本番に効くかどうかを先に読ませる。
   */
  const requestToggle = (row: AppFlagRow, env: AppEnv, enabled: boolean) => {
    if (env !== "main") {
      toggle(row, env, enabled);
      return;
    }
    const params = { label: nameOf(row), operationCode: row.operationCode };
    modals.openConfirmModal({
      title: enabled
        ? tr("admin.appFlagsTable.confirmPublishTitle")
        : tr("admin.appFlagsTable.confirmUnpublishTitle"),
      children: (
        <Stack gap="sm">
          <Text fw={500} size="sm">
            {enabled
              ? tr("admin.appFlagsTable.confirmPublishBody", params)
              : tr("admin.appFlagsTable.confirmUnpublishBody", params)}
          </Text>
          <Text size="sm">
            {enabled
              ? tr("admin.appFlagsTable.confirmPublishEffect")
              : tr("admin.appFlagsTable.confirmUnpublishEffect")}
          </Text>
          {currentEnv !== "main" && (
            <Alert
              color="yellow"
              icon={<IconInfoCircle size={16} />}
              variant="light"
            >
              {tr("admin.appFlagsTable.confirmNotEffectiveHere")}
            </Alert>
          )}
        </Stack>
      ),
      labels: {
        confirm: enabled
          ? tr("admin.appFlagsTable.publish")
          : tr("admin.appFlagsTable.unpublish"),
        cancel: tr("common.cancel"),
      },
      confirmProps: { color: enabled ? "blue" : "red" },
      onConfirm: () => toggle(row, env, enabled),
    });
  };

  const envHeader = (env: AppEnv) => (
    <Group gap={6} wrap="nowrap">
      <span>
        {env === "dev"
          ? tr("admin.appFlagsTable.devVerification")
          : tr("admin.appFlagsTable.mainProduction")}
      </span>
      {env === currentEnv && (
        <Badge
          color={env === "main" ? "red" : "teal"}
          size="xs"
          variant="light"
        >
          {tr("admin.appFlagsTable.thisEnvironment")}
        </Badge>
      )}
    </Group>
  );

  const envSwitch = (env: AppEnv) => ({
    key: env,
    header: envHeader(env),
    width: 190,
    sortable: true,
    sortValue: (r: AppFlagRow) => (enabledValue(r, env) ? 1 : 0),
    render: (r: AppFlagRow) => {
      // 開発中機能（dev-features.json）で固定されている環境は切り替えても
      // 表示が変わらない。押せるスイッチを置くと「有効にしたのに出ない」になる。
      if (r.lockedByFeature[env]) {
        return (
          <Tooltip
            label={tr("admin.appFlagsTable.lockedByFeature")}
            maw={280}
            multiline
            withinPortal
          >
            <Group gap={6} onClick={(e) => e.stopPropagation()} wrap="nowrap">
              <Switch
                aria-label={tr("admin.appFlagsTable.enableLabelInEnv", {
                  label: r.label,
                  env: env,
                })}
                checked={false}
                disabled
                readOnly
                size="sm"
              />
              <IconLock size={14} />
              <Text c="dimmed" size="xs">
                {tr("admin.appFlagsTable.locked")}
              </Text>
            </Group>
          </Tooltip>
        );
      }
      const on = enabledValue(r, env);
      return (
        <Group gap={8} onClick={(e) => e.stopPropagation()} wrap="nowrap">
          <Switch
            aria-label={tr("admin.appFlagsTable.enableLabelInEnv", {
              label: r.label,
              env: env,
            })}
            checked={on}
            color={env === "main" ? "blue" : "teal"}
            onChange={(e) => requestToggle(r, env, e.currentTarget.checked)}
            size="sm"
          />
          <Text c={on ? undefined : "dimmed"} size="xs">
            {env === "main"
              ? on
                ? tr("admin.appFlagsTable.statusPublished")
                : tr("admin.appFlagsTable.statusUnpublished")
              : on
                ? tr("admin.appFlagsTable.statusShown")
                : tr("admin.appFlagsTable.hidden")}
          </Text>
        </Group>
      );
    },
  });

  const columns: Column<AppFlagRow>[] = [
    {
      key: "category",
      header: tr("common.category"),
      width: 110,
      sortable: true,
      sortValue: (r) => r.category,
      render: (r) => (
        <Badge
          color={CATEGORY_COLORS[r.category as keyof typeof CATEGORY_COLORS]}
          size="sm"
          variant="light"
        >
          {categoryLabel(r.category, locale)}
        </Badge>
      ),
    },
    {
      key: "label",
      header: tr("common.apps"),
      sortable: true,
      sortValue: (r) => nameOf(r),
      render: (r) => (
        <Text fw={500} size="sm">
          {nameOf(r)}
        </Text>
      ),
    },
    {
      key: "operationCode",
      header: tr("admin.appFlagsTable.operationCode"),
      width: 110,
      sortable: true,
      sortValue: (r) => r.operationCode,
      render: (r) => (
        <Text ff="mono" size="sm">
          {r.operationCode}
        </Text>
      ),
    },
    envSwitch("dev"),
    envSwitch("main"),
  ];

  return (
    <ListShell
      breadcrumbs={[tr("common.system"), tr("admin.appFlagsTable.apps")]}
      filters={
        <>
          <Select
            aria-label={tr("common.category")}
            clearable
            data={categoryOptions}
            onChange={setCategory}
            placeholder={tr("common.category")}
            value={category}
            w={isMobile ? 120 : 140}
          />
          <Select
            aria-label={tr("admin.appFlagsTable.mainStatus")}
            clearable
            data={[
              {
                value: "published",
                label: tr("admin.appFlagsTable.statusPublished"),
              },
              {
                value: "unpublished",
                label: tr("admin.appFlagsTable.statusUnpublished"),
              },
            ]}
            onChange={setMainStatus}
            placeholder={tr("admin.appFlagsTable.mainStatus")}
            value={mainStatus}
            w={isMobile ? 120 : 160}
          />
        </>
      }
      onReset={reset}
      search={
        <TextInput
          aria-label={tr("admin.appFlagsTable.searchByAppNameOrOperation")}
          leftSection={<IconSearch size={14} />}
          onChange={(e) => setSearch(e.currentTarget.value)}
          placeholder={tr("admin.appFlagsTable.searchByAppNameOrOperation")}
          value={search}
        />
      }
      title={tr("admin.appFlagsTable.apps")}
    >
      <Stack gap="sm" mb="sm">
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
          <SummaryTile
            label={tr("admin.appFlagsTable.currentEnvIs", { env: currentEnv })}
            value={
              <Badge
                color={currentEnv === "main" ? "red" : "teal"}
                size="lg"
                variant="light"
              >
                {currentEnv === "main"
                  ? tr("admin.appFlagsTable.mainProduction")
                  : tr("admin.appFlagsTable.devVerification")}
              </Badge>
            }
          />
          <SummaryTile
            label={tr("admin.appFlagsTable.publishedInMain")}
            suffix={tr("admin.appFlagsTable.ofTotal", { total })}
            value={publishedCount}
          />
          <SummaryTile
            label={tr("admin.appFlagsTable.visibleInDev")}
            suffix={tr("admin.appFlagsTable.ofTotal", { total })}
            value={shownInDevCount}
          />
        </SimpleGrid>
        <Alert
          color={currentEnv === "main" ? "red" : "blue"}
          icon={
            currentEnv === "main" ? (
              <IconAlertTriangle size={16} />
            ) : (
              <IconInfoCircle size={16} />
            )
          }
          variant="light"
        >
          {currentEnv === "main"
            ? tr("admin.appFlagsTable.effectNoteMain")
            : tr("admin.appFlagsTable.effectNoteDev")}
        </Alert>
      </Stack>
      <DataTable
        columns={columns}
        data={filtered}
        emptyIcon={<IconApps size={24} />}
        emptyMessage={tr("admin.appFlagsTable.thereAreNoApps")}
        getRowId={(r) => r.key}
        urlState
      />
    </ListShell>
  );
}

/** 画面上部の小さな集計（ラベル + 値）。 */
function SummaryTile({
  label,
  value,
  suffix,
}: {
  label: string;
  value: ReactNode;
  suffix?: string;
}) {
  return (
    <Paper p="sm" radius="md" withBorder>
      <Text c="dimmed" size="xs">
        {label}
      </Text>
      <Group align="baseline" gap={6} mt={4} wrap="nowrap">
        {typeof value === "number" ? (
          <Text
            fw={700}
            size="xl"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {value}
          </Text>
        ) : (
          value
        )}
        {suffix && (
          <Text c="dimmed" size="sm">
            {suffix}
          </Text>
        )}
      </Group>
    </Paper>
  );
}
