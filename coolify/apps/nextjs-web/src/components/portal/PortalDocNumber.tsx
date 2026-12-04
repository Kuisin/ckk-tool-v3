"use client";

/**
 * 取引先ポータルの書類番号 + 状態（lib/portal-display-core.ts の見せ方を描くだけ）。
 *
 * 番号は `displayNumber`（設定によっては取引先の注文書番号）、添える番号が
 * あれば小さく並べ、状態を見せる設定ならバッジを付ける。何を出すかはサーバーが
 * 決めて DTO に入れてある — ここで設定を読み直さない。
 */

import { Badge, Group, Text } from "@mantine/core";
import { useTranslations } from "next-intl";
import {
  PORTAL_STATUS_COLOR,
  type PortalStatus,
} from "@/lib/portal-display-core";

export function PortalStatusBadge({ status }: { status: PortalStatus | null }) {
  const tr = useTranslations();
  if (!status) return null;
  return (
    <Badge color={PORTAL_STATUS_COLOR[status]} variant="light">
      {tr(`portal.status.${status}`)}
    </Badge>
  );
}

export function PortalDocNumber({
  displayNumber,
  subNumber,
  portalStatus,
  strong = false,
}: {
  displayNumber: string;
  subNumber: string | null;
  portalStatus: PortalStatus | null;
  /** 狭い画面の行の主役として太字にする。 */
  strong?: boolean;
}) {
  const tr = useTranslations();
  return (
    <Group gap="xs" style={{ minWidth: 0 }} wrap="wrap">
      <Text ff="monospace" fw={strong ? 600 : undefined} size="sm">
        {displayNumber}
      </Text>
      {subNumber ? (
        <Text c="dimmed" size="xs">
          {tr("portal.display.yourRef", { ref: subNumber })}
        </Text>
      ) : null}
      <PortalStatusBadge status={portalStatus} />
    </Group>
  );
}
