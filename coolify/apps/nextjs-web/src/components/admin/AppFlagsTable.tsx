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
import { PageHeader } from "@/components/ui/PageHeader";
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

  const envLabel = (env: AppEnv) =>
    env === "dev"
      ? tr("admin.appFlagsTable.devVerification")
      : tr("admin.appFlagsTable.mainProduction");

  const statusText = (env: AppEnv, on: boolean) =>
    env === "main"
      ? on
        ? tr("admin.appFlagsTable.statusPublished")
        : tr("admin.appFlagsTable.statusUnpublished")
      : on
        ? tr("admin.appFlagsTable.statusShown")
        : tr("admin.appFlagsTable.hidden");

  const envHeader = (env: AppEnv) => (
    <Group gap={6} wrap="nowrap">
      <span>{envLabel(env)}</span>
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

  /**
   * 環境 1 つ分のスイッチ。表のセルとモバイルのカードで同じものを使う。
   * モバイルはタッチなので大きめ（md）にする。
   */
  const envControl = (r: AppFlagRow, env: AppEnv) => {
    const size = isMobile ? "lg" : "sm";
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
              size={size}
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
    // 状態の文字を Switch の label にする — 文字を押しても切り替わるので、
    // タッチで当たる範囲が広がる（design.md §20.1）。
    return (
      <Switch
        aria-label={tr("admin.appFlagsTable.enableLabelInEnv", {
          label: r.label,
          env: env,
        })}
        checked={on}
        color={env === "main" ? "blue" : "teal"}
        label={
          <Text c={on ? undefined : "dimmed"} size={isMobile ? "sm" : "xs"}>
            {statusText(env, on)}
          </Text>
        }
        onChange={(e) => requestToggle(r, env, e.currentTarget.checked)}
        onClick={(e) => e.stopPropagation()}
        size={size}
      />
    );
  };

  const envSwitch = (env: AppEnv) => ({
    key: env,
    header: envHeader(env),
    width: 190,
    sortable: true,
    sortValue: (r: AppFlagRow) => (enabledValue(r, env) ? 1 : 0),
    render: (r: AppFlagRow) => envControl(r, env),
  });

  /**
   * モバイルの 1 行 = 1 カード（design.md §8.1）。列を横に 5 つ並べると
   * スイッチが画面外に出るので、名前の下に環境 2 つを横並びで置く。
   * いまの環境を先に（左に）置く — 押して効くのはそちらだから。
   */
  const envOrder: AppEnv[] =
    currentEnv === "main" ? ["main", "dev"] : ["dev", "main"];
  const renderCard = (r: AppFlagRow) => (
    <Stack gap="xs">
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Text fw={600} size="sm" truncate>
            {nameOf(r)}
          </Text>
          <Text c="dimmed" ff="mono" size="xs">
            {r.operationCode}
          </Text>
        </Stack>
        <Badge
          color={CATEGORY_COLORS[r.category as keyof typeof CATEGORY_COLORS]}
          size="sm"
          style={{ flexShrink: 0 }}
          variant="light"
        >
          {categoryLabel(r.category, locale)}
        </Badge>
      </Group>
      <SimpleGrid cols={2} spacing="xs">
        {envOrder.map((env) => (
          <Paper
            bg={
              env === currentEnv
                ? "var(--mantine-color-default-hover)"
                : undefined
            }
            key={env}
            p="xs"
            radius="sm"
            withBorder
          >
            <Group gap={4} mb={6} wrap="nowrap">
              <Text c="dimmed" size="xs" truncate>
                {envLabel(env)}
              </Text>
              {env === currentEnv && (
                <Badge
                  color={env === "main" ? "red" : "teal"}
                  size="xs"
                  style={{ flexShrink: 0 }}
                  variant="light"
                >
                  {tr("admin.appFlagsTable.thisEnvironment")}
                </Badge>
              )}
            </Group>
            {envControl(r, env)}
          </Paper>
        ))}
      </SimpleGrid>
    </Stack>
  );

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

  // 集計と説明は検索の上に置く — 画面を開いて最初に読むのは「いまどの
  // 環境で、何が公開されているか」で、検索はその後の操作だから。
  // ListShell は見出しの直下に検索の枠を置くので、見出しはここで出して
  // ListShell は embedded にする。
  return (
    <Stack gap="md">
      <PageHeader
        breadcrumbs={[tr("common.system"), tr("admin.appFlagsTable.apps")]}
        title={tr("admin.appFlagsTable.apps")}
      />
      <Stack gap="sm">
        <SimpleGrid cols={3} spacing={isMobile ? "xs" : "sm"}>
          <SummaryTile
            compact={isMobile}
            label={
              isMobile
                ? tr("admin.appFlagsTable.thisEnvironment")
                : tr("admin.appFlagsTable.currentEnvIs", { env: currentEnv })
            }
            value={
              <Badge
                color={currentEnv === "main" ? "red" : "teal"}
                size={isMobile ? "md" : "lg"}
                variant="light"
              >
                {isMobile ? currentEnv : envLabel(currentEnv)}
              </Badge>
            }
          />
          <SummaryTile
            compact={isMobile}
            label={tr("admin.appFlagsTable.publishedInMain")}
            suffix={
              isMobile
                ? `/ ${total}`
                : tr("admin.appFlagsTable.ofTotal", { total })
            }
            value={publishedCount}
          />
          <SummaryTile
            compact={isMobile}
            label={tr("admin.appFlagsTable.visibleInDev")}
            suffix={
              isMobile
                ? `/ ${total}`
                : tr("admin.appFlagsTable.ofTotal", { total })
            }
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
      <ListShell
        breadcrumbs={[tr("common.system"), tr("admin.appFlagsTable.apps")]}
        embedded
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
        <DataTable
          columns={columns}
          data={filtered}
          emptyIcon={<IconApps size={24} />}
          emptyMessage={tr("admin.appFlagsTable.thereAreNoApps")}
          getRowId={(r) => r.key}
          renderCard={renderCard}
          urlState
        />
      </ListShell>
    </Stack>
  );
}

/** 画面上部の小さな集計（ラベル + 値）。 */
function SummaryTile({
  label,
  value,
  suffix,
  compact = false,
}: {
  label: string;
  value: ReactNode;
  suffix?: string;
  /** モバイル: 3 枚を横に並べるので余白と数字を詰める。 */
  compact?: boolean;
}) {
  return (
    <Paper
      p={compact ? "xs" : "sm"}
      radius="md"
      style={{ minWidth: 0 }}
      withBorder
    >
      <Text c="dimmed" lineClamp={2} size="xs">
        {label}
      </Text>
      <Group align="baseline" gap={compact ? 4 : 6} mt={4} wrap="nowrap">
        {typeof value === "number" ? (
          <Text
            fw={700}
            size={compact ? "lg" : "xl"}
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
