"use client";

/**
 * ClientPagination — 手元に読み込み済みの配列をページに切って見せる。
 *
 * 一覧のデータを Server Component が全部（または上限付きで）渡してくる画面用。
 * サーバー側でページを切る一覧（DataTable）とは別物で、件数が数百までのパネル
 * （XP11 のアカウント・書類リンク）に使う。1 ページに収まるときはページ送りを
 * 出さない。行が減って今のページが無くなったら最後のページへ寄せる。
 */

import { Group, Pagination, Text } from "@mantine/core";
import { useTranslations } from "next-intl";
import { useState } from "react";

export function usePaged<T>(rows: readonly T[], pageSize: number) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  return {
    pageRows: rows.slice(start, start + pageSize),
    page: current,
    pageCount,
    setPage,
    from: rows.length === 0 ? 0 : start + 1,
    to: Math.min(start + pageSize, rows.length),
    total: rows.length,
  };
}

export function PagedFooter({
  paged,
}: {
  paged: ReturnType<typeof usePaged<unknown>>;
}) {
  const tr = useTranslations();
  if (paged.pageCount <= 1) return null;
  return (
    <Group gap="sm" justify="space-between" mt="sm" wrap="wrap">
      <Text c="dimmed" size="xs">
        {tr("common.pageRange", {
          from: paged.from,
          to: paged.to,
          total: paged.total,
        })}
      </Text>
      <Pagination
        onChange={paged.setPage}
        size="sm"
        total={paged.pageCount}
        value={paged.page}
      />
    </Group>
  );
}
