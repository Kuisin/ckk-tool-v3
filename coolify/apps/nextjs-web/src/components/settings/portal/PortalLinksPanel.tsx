"use client";

/**
 * XP11 一覧の「書類リンク」— 発行済みの書類リンクを**アカウントを問わず**並べる。
 *
 * アカウント詳細の一覧は `portal_account_id` で引くので、アカウントに紐づかない
 * リンク（書類詳細の「ポータル共有」で宛先アドレスだけを指定したもの、見積書の
 * メール送付で発行したもの）はそこに出ない。失効できる場所が無いリンクを作らない
 * ために、ここで全件（直近 100 件）を見せる。
 *
 * 置く操作は失効だけ（アクセスを減らす操作。承認は要らない）。
 */

import { Badge, Card, Group, Stack, Text } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DangerButton } from "@/components/ui/buttons";
import { PagedFooter, usePaged } from "@/components/ui/ClientPagination";
import { docNo } from "@/lib/doc-number";
import {
  isPortalDocumentType,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";
import { openLinkChangeModal } from "./LinkChangeModal";
import type { PortalLinkView } from "./PortalAccountDetailView";

export function PortalLinksPanel({ links }: { links: PortalLinkView[] }) {
  const tr = useTranslations();
  const router = useRouter();
  const paged = usePaged(links, 10);

  // 失効は削除の申請（理由必須・承認を通す。段が無ければその場で失効）。
  function revoke(id: string, expiresAt: string) {
    openLinkChangeModal({
      tr,
      linkId: id,
      kind: "DELETE",
      currentExpiresAt: expiresAt,
      onDone: () => router.refresh(),
    });
  }

  return (
    <Stack gap="xs">
      {/* 見出しはタブ（XP11「書類リンク」）が兼ねる。 */}
      <Text c="dimmed" size="xs">
        {tr("settings.portal.documentLinksIntro")}
      </Text>
      {links.length === 0 ? (
        <Text c="dimmed" size="sm">
          {tr("settings.portal.noLinksIssuedYet")}
        </Text>
      ) : (
        <Stack gap="xs">
          {paged.pageRows.map((l) => (
            <Card key={l.id} padding="sm" radius="md" withBorder>
              <Group gap="sm" justify="space-between" wrap="wrap">
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Group gap="xs" wrap="wrap">
                    <Badge
                      color={l.policy === "VERIFY" ? "green" : "orange"}
                      size="sm"
                      variant="light"
                    >
                      {l.policy === "VERIFY"
                        ? tr("settings.portal.verified")
                        : tr("settings.portal.linkOnly")}
                    </Badge>
                    {isPortalDocumentType(l.resourceType) ? (
                      <Text size="sm">
                        {portalDocumentLabel(l.resourceType, tr)}
                      </Text>
                    ) : null}
                    <Text ff="monospace" size="sm">
                      {docNo(l.resourceId)}
                    </Text>
                    {l.revokedAt ? (
                      <Badge color="gray" size="sm" variant="light">
                        {tr("settings.portal.revoked")}
                      </Badge>
                    ) : null}
                  </Group>
                  <Text c="dimmed" size="xs">
                    {tr("settings.portal.linkSummary", {
                      email: l.maskedEmail ?? "—",
                      count: l.useCount,
                      date: l.expiresAt.slice(0, 10),
                    })}
                  </Text>
                </Stack>
                {l.revokedAt ? null : (
                  <DangerButton
                    onClick={() => revoke(l.id, l.expiresAt)}
                    size="compact-sm"
                    variant="outline"
                  >
                    {tr("common.revoke2")}
                  </DangerButton>
                )}
              </Group>
            </Card>
          ))}
          <PagedFooter paged={paged} />
        </Stack>
      )}
    </Stack>
  );
}
