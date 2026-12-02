"use client";

/**
 * DataTable.tsx — Unified rich table for every list page (design.md §14).
 *
 * Ported from design-preview (designs/lib/data-table.tsx). Features:
 *  - column-header sorting (asc/desc indicators, client-side)
 *  - pagination (page size selector + range label)
 *  - row selection (checkbox + select-all/indeterminate) → bulk action bar
 *  - per-row actions (trailing menu)
 *  - column visibility toggle (compact density is always on)
 *  - sticky header, row click → detail
 *  - responsive: desktop table ↔ mobile divider-row list (with a select-all
 *    header row when selectable); per-row content via `renderCard`
 *
 * One component drives all ~25 list screens so table behaviour stays consistent.
 */

import {
  ActionIcon,
  Box,
  Center,
  Checkbox,
  Divider,
  Group,
  Menu,
  Pagination,
  ScrollArea,
  Select,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import {
  IconAdjustmentsHorizontal,
  IconArrowsSort,
  IconChevronDown,
  IconChevronUp,
  IconColumns3,
  IconDotsVertical,
  IconInbox,
} from "@tabler/icons-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useTableSettings } from "@/components/layout/TableSettingsProvider";
import { useUrlTableState } from "@/hooks/useUrlState";
import { useIsMobile } from "@/hooks/useViewport";
import { tableSettingKey } from "@/lib/table-settings-core";

/** 幅未指定の列の既定幅（px）。列幅ドラッグ・truncate の基準。 */
const DEFAULT_COL_WIDTH = 180;
const MIN_COL_WIDTH = 60;

export type SortDir = "asc" | "desc";

export interface Column<T> {
  /** Unique key, also used as the sort key. */
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  width?: number | string;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  /** Value used for client-side sorting; defaults to the rendered string. */
  sortValue?: (row: T) => string | number;
  /** Can be hidden via the column-visibility menu. */
  hideable?: boolean;
  /** Set false to opt out of single-line truncation (e.g. wrap-heavy cells). */
  truncate?: boolean;
}

export interface BulkAction<T> {
  label: string;
  icon?: ReactNode;
  color?: string;
  onAction?: (rows: T[]) => void;
}

export interface RowAction<T> {
  label: string;
  icon?: ReactNode;
  color?: string;
  onAction?: (row: T) => void;
}

export interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Mobile card renderer; falls back to a generic two-line card if omitted. */
  renderCard?: (row: T) => ReactNode;
  selectable?: boolean;
  bulkActions?: BulkAction<T>[];
  rowActions?: (row: T) => RowAction<T>[];
  pageSize?: number;
  defaultSort?: { key: string; dir: SortDir };
  /**
   * ページ・ページサイズ・ソートを URL search params（page/size/sort）に保持
   * する（design.md §8.1 / ページ共有）。画面に 1 つの主テーブルだけ有効化する
   * こと — 詳細タブ内のサブテーブルでは使わない（パラメータが衝突する）。
   */
  urlState?: boolean;
  /**
   * `urlState=true` のときの URL 更新モード。既定 "client"
   * （`window.history.replaceState` — サーバー往復なし）。"server" は
   * `router.replace` で RSC を再取得する — サーバー側でページング・絞り込み
   * をする画面（SY07 操作履歴等）向け。`useUrlPatcher` と同じ約束
   * （hooks/useUrlState.ts）。
   */
  urlMode?: "client" | "server";
  /**
   * サーバー側でページングした結果を渡すときの**全体の件数**。渡すと `data`
   * を「現在のページそのもの」として扱い、内部の並べ替え・slice を行わない
   * （並べ替え・絞り込みは呼び出し元がサーバーでやる — `sortable` は `at` の
   * ような索引のある列だけに限ること。見えている 20 行だけを並べ替えて
   * 全体を並べ替えたように見せるのは、並べ替えを提供しないより悪い）。
   * 選択（selectable）は読み込み済みページ内だけが対象になる。渡さなければ
   * 既存の全画面と同じ（このコンポーネントは常にクライアント側で
   * 並べ替え・ページングする）。
   */
  totalCount?: number;
  /**
   * 「表示する列」を覚えるときの表の名前。**同じ画面に表が 2 つ以上あるときだけ**
   * 渡す（既定は画面のパスなので、1 画面 1 表なら不要）。渡さないと 2 つの表が
   * 同じ設定を共有してしまう。
   */
  settingsKey?: string;
  stickyHeader?: boolean;
  emptyIcon?: ReactNode;
  emptyMessage?: string;
  emptyAction?: ReactNode;
}

const PAGE_SIZES = ["10", "20", "50", "100"];

export function DataTable<T>({
  data,
  columns,
  getRowId,
  onRowClick,
  renderCard,
  selectable = false,
  bulkActions = [],
  rowActions,
  pageSize: initialPageSize = 10,
  defaultSort,
  urlState = false,
  urlMode = "client",
  totalCount,
  settingsKey,
  stickyHeader = true,
  emptyIcon,
  emptyMessage: emptyMessageProp,
  emptyAction,
}: DataTableProps<T>) {
  const tr = useTranslations();
  const emptyMessage = emptyMessageProp ?? tr("ui.dataTable.noData");
  const isMobile = useIsMobile();
  // URL 同期モード（urlState=true）はページ・サイズ・ソートを search params に
  // 保持し、ローカル state を使わない。フック自体は無条件に呼ぶ（React の規則）。
  const urlTable = useUrlTableState(urlMode);
  // totalCount が渡されていれば、data は「サーバーが返した現在のページ」
  // そのもの — 内部でもう一度並べ替え・slice をすると二重にページングされる。
  const serverPaged = totalCount !== undefined;
  const [localSort, setLocalSort] = useState<{
    key: string;
    dir: SortDir;
  } | null>(defaultSort ?? null);
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(initialPageSize);
  const sort = urlState ? (urlTable.sort ?? defaultSort ?? null) : localSort;
  const page = urlState ? urlTable.page : localPage;
  const pageSize = urlState
    ? (urlTable.pageSize ?? initialPageSize)
    : localPageSize;
  const setSort = urlState ? urlTable.setSort : setLocalSort;
  const setPage = urlState ? urlTable.setPage : setLocalPage;
  const setPageSize = (v: number) => {
    if (urlState) {
      urlTable.setPageSize(v); // page も同時にリセット
    } else {
      setLocalPageSize(v);
      setLocalPage(1);
    }
  };
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // 「表示する列」は端末ではなく DB（app.user_view_settings）に持つので、
  // 別の端末で開いても同じ列が隠れている。読み書きは Context 経由
  // （レイアウトが 1 回だけまとめて読む — 表ごとに往復させない）。
  const pathname = usePathname();
  const tableKey = tableSettingKey(pathname, settingsKey);
  const tableSettings = useTableSettings();
  const hidden = useMemo(
    () => new Set(tableSettings.hiddenFor(tableKey)),
    [tableSettings, tableKey],
  );

  // ── 列幅（ドラッグでリサイズ）───────────────────────────────────────────────
  const [colWidths, setColWidths] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      columns.map((c) => [
        c.key,
        typeof c.width === "number" ? c.width : DEFAULT_COL_WIDTH,
      ]),
    ),
  );
  const dragRef = useRef<{
    key: string;
    startX: number;
    startW: number;
  } | null>(null);
  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      key,
      startX: e.clientX,
      startW: colWidths[key] ?? DEFAULT_COL_WIDTH,
    };
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const w = Math.max(MIN_COL_WIDTH, d.startW + (ev.clientX - d.startX));
      setColWidths((s) => ({ ...s, [d.key]: w }));
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const visibleColumns = columns.filter((c) => !hidden.has(c.key));
  const hideableColumns = columns.filter((c) => c.hideable);

  const toggleHidden = (key: string) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    tableSettings.setHidden(tableKey, [...next]);
  };

  // ── Sorting ────────────────────────────────────────────────────────────────
  const sorted = useMemo(() => {
    // サーバー側でページング済みの結果を、見えている 20 行だけでもう一度
    // 並べ替えると「全体を並べ替えたつもり」の嘘になる。並べ替えはサーバーが
    // 既にやっている前提で data の順序をそのまま使う。
    if (serverPaged) return data;
    if (!sort) return data;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return data;
    const sortValueOf = (row: T): string | number => {
      if (col.sortValue) return col.sortValue(row);
      const r = col.render(row);
      return typeof r === "string" || typeof r === "number"
        ? r
        : String(r ?? "");
    };
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = sortValueOf(a);
      const bv = sortValueOf(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [data, sort, columns, serverPaged]);

  // ── Pagination ───────────────────────────────────────────────────────────--
  // サーバー側でページング済みなら data がそのまま「このページの行」で、
  // 件数もサーバーが数えた totalCount を使う（sorted.length は「読み込んだ
  // 行数」でしかなく全体の件数ではない）。
  const total = serverPaged ? totalCount : sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = serverPaged ? page : Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageRows = serverPaged ? sorted : sorted.slice(start, start + pageSize);

  // ── Selection ───────────────────────────────────────────────────────────---
  const pageIds = pageRows.map(getRowId);
  const allOnPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOnPageSelected = pageIds.some((id) => selected.has(id));
  const selectedRows = sorted.filter((r) => selected.has(getRowId(r)));

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (allOnPageSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };
  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSort = (key: string) => {
    // 値渡し（URL 同期モードの setSort は updater 関数を受けない）
    const next =
      !sort || sort.key !== key
        ? ({ key, dir: "asc" } as const)
        : sort.dir === "asc"
          ? ({ key, dir: "desc" } as const)
          : null; // third click clears
    setSort(next);
  };

  // ── Empty state ──────────────────────────────────────────────────────────--
  if (total === 0) {
    return (
      <Center py="xl">
        <Stack align="center" gap="sm">
          <ThemeIcon color="gray" size="xl" variant="light">
            {emptyIcon ?? <IconInbox size={24} />}
          </ThemeIcon>
          <Text c="dimmed" size="sm">
            {emptyMessage}
          </Text>
          {emptyAction}
        </Stack>
      </Center>
    );
  }

  // ── Toolbar (bulk bar / column + density controls) ──────────────────────────
  const toolbar = (
    <Group justify="space-between" mb="xs" wrap="nowrap">
      <Box className="min-w-0">
        {selectable && selected.size > 0 && (
          <Group gap="xs" wrap="nowrap">
            <Text fw={600} size="sm">
              {tr("ui.dataTable.selectedCount", { count: selected.size })}
            </Text>
            {bulkActions.map((a) => (
              <ActionIcon.Group key={a.label}>
                <Tooltip label={a.label} withinPortal>
                  <ActionIcon
                    aria-label={a.label}
                    color={a.color ?? "blue"}
                    onClick={() => a.onAction?.(selectedRows)}
                    variant="light"
                  >
                    {a.icon ?? <IconAdjustmentsHorizontal size={16} />}
                  </ActionIcon>
                </Tooltip>
              </ActionIcon.Group>
            ))}
            <Text
              c="dimmed"
              className="cursor-pointer"
              onClick={() => setSelected(new Set())}
              size="xs"
            >
              {tr("ui.dataTable.clearSelection")}
            </Text>
          </Group>
        )}
      </Box>
      {!isMobile && hideableColumns.length > 0 && (
        <Group gap={4} wrap="nowrap">
          <Menu
            closeOnItemClick={false}
            position="bottom-end"
            shadow="md"
            withinPortal
          >
            <Menu.Target>
              <Tooltip label={tr("ui.dataTable.columns")} withinPortal>
                <ActionIcon
                  aria-label={tr("ui.dataTable.columns")}
                  color="gray"
                  variant="subtle"
                >
                  <IconColumns3 size={16} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{tr("common.columnsToShow")}</Menu.Label>
              <Stack gap="xs" px="sm" py={4}>
                {hideableColumns.map((c) => (
                  <Checkbox
                    checked={!hidden.has(c.key)}
                    key={c.key}
                    label={typeof c.header === "string" ? c.header : c.key}
                    onChange={() => toggleHidden(c.key)}
                    size="xs"
                  />
                ))}
              </Stack>
            </Menu.Dropdown>
          </Menu>
        </Group>
      )}
    </Group>
  );

  // ── Mobile list (header row + divider-separated rows, no per-row card) ───────
  if (isMobile) {
    return (
      <Stack gap={0}>
        {selectable && (
          <>
            <Group gap="sm" justify="space-between" py="xs" wrap="nowrap">
              <Group gap="sm" wrap="nowrap">
                <Checkbox
                  aria-label={tr("ui.dataTable.selectAll")}
                  checked={allOnPageSelected}
                  indeterminate={someOnPageSelected && !allOnPageSelected}
                  onChange={toggleAll}
                  size="xs"
                />
                <Text c="dimmed" fw={600} size="xs">
                  {selected.size > 0
                    ? tr("ui.dataTable.selectedCount", { count: selected.size })
                    : tr("ui.dataTable.selectAll")}
                </Text>
              </Group>
              {selected.size > 0 && (
                <Group gap="xs" wrap="nowrap">
                  {bulkActions.map((a) => (
                    <Tooltip key={a.label} label={a.label} withinPortal>
                      <ActionIcon
                        aria-label={a.label}
                        color={a.color ?? "blue"}
                        onClick={() => a.onAction?.(selectedRows)}
                        variant="light"
                      >
                        {a.icon ?? <IconAdjustmentsHorizontal size={16} />}
                      </ActionIcon>
                    </Tooltip>
                  ))}
                  <Text
                    c="dimmed"
                    className="cursor-pointer"
                    onClick={() => setSelected(new Set())}
                    size="xs"
                  >
                    {tr("ui.dataTable.clearSelection")}
                  </Text>
                </Group>
              )}
            </Group>
            <Divider />
          </>
        )}
        <Stack gap={0}>
          {pageRows.map((row, i) => {
            const id = getRowId(row);
            const actions = rowActions?.(row) ?? [];
            return (
              <Box key={id}>
                {i > 0 && <Divider />}
                <Group align="flex-start" gap="sm" py="sm" wrap="nowrap">
                  {selectable && (
                    // Centered within one title line so it sits inline with the
                    // first line (e.g. the company name), not the row top.
                    <Box
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        alignItems: "center",
                        display: "flex",
                        fontSize: "var(--mantine-font-size-sm)",
                        height: "calc(var(--mantine-font-size-sm) * 1.55)",
                      }}
                    >
                      <Checkbox
                        aria-label={tr("ui.dataTable.selectRows")}
                        checked={selected.has(id)}
                        onChange={() => toggleOne(id)}
                        size="xs"
                      />
                    </Box>
                  )}
                  <Box
                    className={
                      onRowClick
                        ? "min-w-0 flex-1 cursor-pointer"
                        : "min-w-0 flex-1"
                    }
                    onClick={() => onRowClick?.(row)}
                  >
                    {renderCard ? (
                      renderCard(row)
                    ) : (
                      <DefaultCard columns={visibleColumns} row={row} />
                    )}
                  </Box>
                  {actions.length > 0 && (
                    // 行アクション（デスクトップの末尾メニューと同等 — モバイル
                    // でも全操作へ到達できるようにする）
                    <Box onClick={(e) => e.stopPropagation()}>
                      <Menu position="bottom-end" shadow="md" withinPortal>
                        <Menu.Target>
                          <ActionIcon
                            aria-label={tr("common.actions")}
                            color="gray"
                            variant="subtle"
                          >
                            <IconDotsVertical size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          {actions.map((a) => (
                            <Menu.Item
                              color={a.color}
                              key={a.label}
                              leftSection={a.icon}
                              onClick={() => a.onAction?.(row)}
                            >
                              {a.label}
                            </Menu.Item>
                          ))}
                        </Menu.Dropdown>
                      </Menu>
                    </Box>
                  )}
                </Group>
              </Box>
            );
          })}
        </Stack>
        <PaginationBar
          count={pageRows.length}
          isMobile
          onPage={setPage}
          onPageSize={(v) => {
            setPageSize(v);
            setPage(1);
          }}
          page={safePage}
          pageSize={pageSize}
          start={start}
          total={total}
          totalPages={totalPages}
        />
      </Stack>
    );
  }

  // ── Desktop table (compact body rows, non-compact header) ───────────────────
  const rowPy = 2;
  const cellPad = { paddingTop: rowPy, paddingBottom: rowPy };
  // Header keeps the old (non-compact) padding for readability.
  const headerPad = { paddingTop: 4, paddingBottom: 4 };

  return (
    <Stack gap="xs">
      {toolbar}
      <ScrollArea>
        <Table
          highlightOnHover={!!onRowClick}
          layout="fixed"
          stickyHeader={stickyHeader}
          striped
          style={{ minWidth: "100%", width: "max-content" }}
          verticalSpacing={rowPy}
        >
          <Table.Thead>
            <Table.Tr>
              {selectable && (
                <Table.Th style={{ width: 40, ...headerPad }}>
                  <Checkbox
                    aria-label={tr("ui.dataTable.selectAll")}
                    checked={allOnPageSelected}
                    indeterminate={someOnPageSelected && !allOnPageSelected}
                    onChange={toggleAll}
                    size="xs"
                  />
                </Table.Th>
              )}
              {visibleColumns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <Table.Th
                    key={c.key}
                    onClick={c.sortable ? () => toggleSort(c.key) : undefined}
                    style={{
                      width: colWidths[c.key] ?? DEFAULT_COL_WIDTH,
                      textAlign: c.align,
                      cursor: c.sortable ? "pointer" : undefined,
                      position: "relative",
                      ...headerPad,
                    }}
                  >
                    <Group
                      gap={4}
                      justify={c.align === "right" ? "flex-end" : "flex-start"}
                      wrap="nowrap"
                    >
                      <Text
                        c="dimmed"
                        component="span"
                        fw={600}
                        size="xs"
                        truncate
                      >
                        {c.header}
                      </Text>
                      {c.sortable &&
                        (active ? (
                          sort?.dir === "asc" ? (
                            <IconChevronUp size={12} />
                          ) : (
                            <IconChevronDown size={12} />
                          )
                        ) : (
                          <IconArrowsSort className="opacity-40" size={12} />
                        ))}
                    </Group>
                    {/* 列幅ドラッグハンドル（右端） */}
                    <Box
                      aria-hidden
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => startResize(c.key, e)}
                      style={{
                        position: "absolute",
                        top: 0,
                        right: 0,
                        height: "100%",
                        width: 8,
                        cursor: "col-resize",
                        userSelect: "none",
                        touchAction: "none",
                      }}
                    />
                  </Table.Th>
                );
              })}
              {rowActions && <Table.Th style={{ width: 48, ...headerPad }} />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {pageRows.map((row) => {
              const id = getRowId(row);
              const actions = rowActions?.(row) ?? [];
              return (
                <Table.Tr
                  bg={
                    selected.has(id)
                      ? "var(--mantine-color-blue-light)"
                      : undefined
                  }
                  className={onRowClick ? "cursor-pointer" : undefined}
                  key={id}
                >
                  {selectable && (
                    <Table.Td
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: 40, ...cellPad }}
                    >
                      <Checkbox
                        aria-label={tr("ui.dataTable.selectRows")}
                        checked={selected.has(id)}
                        onChange={() => toggleOne(id)}
                        size="xs"
                      />
                    </Table.Td>
                  )}
                  {visibleColumns.map((c) => (
                    <Table.Td
                      key={c.key}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      style={{
                        textAlign: c.align,
                        maxWidth: colWidths[c.key] ?? DEFAULT_COL_WIDTH,
                        overflow: "hidden",
                        ...cellPad,
                      }}
                    >
                      {c.truncate === false ? (
                        c.render(row)
                      ) : (
                        <Box
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.render(row)}
                        </Box>
                      )}
                    </Table.Td>
                  ))}
                  {rowActions && (
                    <Table.Td
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: 48, ...cellPad }}
                    >
                      {actions.length > 0 && (
                        <Menu position="bottom-end" shadow="md" withinPortal>
                          <Menu.Target>
                            <ActionIcon
                              aria-label={tr("common.actions")}
                              color="gray"
                              variant="subtle"
                            >
                              <IconDotsVertical size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            {actions.map((a) => (
                              <Menu.Item
                                color={a.color}
                                key={a.label}
                                leftSection={a.icon}
                                onClick={() => a.onAction?.(row)}
                              >
                                {a.label}
                              </Menu.Item>
                            ))}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Table.Td>
                  )}
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      <PaginationBar
        count={pageRows.length}
        onPage={setPage}
        onPageSize={(v) => {
          setPageSize(v);
          setPage(1);
        }}
        page={safePage}
        pageSize={pageSize}
        start={start}
        total={total}
        totalPages={totalPages}
      />
    </Stack>
  );
}

// ── Pagination bar ────────────────────────────────────────────────────────────
function PaginationBar({
  total,
  start,
  count,
  page,
  totalPages,
  pageSize,
  onPage,
  onPageSize,
  isMobile,
}: {
  total: number;
  start: number;
  count: number;
  page: number;
  totalPages: number;
  pageSize: number;
  onPage: (p: number) => void;
  onPageSize: (s: number) => void;
  isMobile?: boolean;
}) {
  const tr = useTranslations();
  // Mantine の Pagination は矢印ボタンに名前を付けない（読み上げでは
  // 「ボタン」としか言われない）— design.md §18.2。
  const controlLabels = {
    first: tr("ui.dataTable.firstPage"),
    previous: tr("ui.dataTable.previousPage"),
    next: tr("ui.dataTable.nextPage"),
    last: tr("ui.dataTable.lastPage"),
  } as const;
  return (
    <Group justify="space-between" mt={4} wrap="nowrap">
      <Text c="dimmed" className="whitespace-nowrap" size="xs">
        {total === 0
          ? tr("ui.dataTable.zeroItems")
          : tr("ui.dataTable.itemRange", {
              start: start + 1,
              end: start + count,
              total,
            })}
      </Text>
      <Group gap="xs" wrap="nowrap">
        {!isMobile && (
          <Select
            allowDeselect={false}
            aria-label={tr("ui.dataTable.rowsToShow")}
            data={PAGE_SIZES.map((s) => ({
              value: s,
              label: tr("ui.dataTable.itemsCount", { count: s }),
            }))}
            onChange={(v) => v && onPageSize(Number(v))}
            size="xs"
            value={String(pageSize)}
            w={92}
          />
        )}
        <Pagination
          getControlProps={(control) => ({
            "aria-label": controlLabels[control],
          })}
          onChange={onPage}
          siblings={isMobile ? 0 : 1}
          size="sm"
          total={totalPages}
          value={page}
          withControls
        />
      </Group>
    </Group>
  );
}

// ── Generic fallback mobile row (no card chrome; rows are divider-separated) ────
function DefaultCard<T>({ columns, row }: { columns: Column<T>[]; row: T }) {
  const [first, ...rest] = columns;
  return (
    <Stack gap={4}>
      {first && (
        <Text fw={600} size="sm">
          {first.render(row)}
        </Text>
      )}
      <Group gap="md" wrap="wrap">
        {rest.slice(0, 4).map((c) => (
          <Group gap={4} key={c.key}>
            <Text c="dimmed" size="xs">
              {c.header}:
            </Text>
            <Text size="xs">{c.render(row)}</Text>
          </Group>
        ))}
      </Group>
    </Stack>
  );
}
