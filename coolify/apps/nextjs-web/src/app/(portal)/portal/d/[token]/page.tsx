/**
 * /portal/d/[token] — 書類 1 件へのトークン URL。
 *
 * LINK_ONLY … URL の所持だけで開く。その場でリンク限定セッションを張って
 *             書類ページへ送る。
 * VERIFY    … **この時点では中身を一切返さない**。出すのはマスクした宛先
 *             ヒント（k***@e***.co.jp）だけで、確認コードは**リンクに束縛
 *             されたアドレスへのみ**送る。転送されたリンクは転送先では無価値。
 *
 * 失効・期限切れ・回数切れ・存在しないは**画面上すべて同じ**（区別すると
 * 「そのリンクは存在したが期限切れ」と教えてしまう）。区別は login_attempts の中だけ。
 */

import { Alert, Card, Stack, Text, Title } from "@mantine/core";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { PortalLinkOpenForm } from "@/components/portal/PortalLinkOpenForm";
import { PortalLinkVerifyForm } from "@/components/portal/PortalLinkVerifyForm";
import { resolveDeviceContext } from "@/lib/device-signals";
import type { Tr } from "@/lib/i18n";
import type { LoginFailureReason } from "@/lib/login-attempt-core";
import { recordLoginAttempt } from "@/lib/login-attempts";
import { recordLinkEvent } from "@/lib/portal-access-log";
import { resolvePortalLink } from "@/lib/portal-links";
import { maskEmail } from "@/lib/portal-mail-core";
import { requirePortalFeature } from "@/lib/portal-page";
import {
  checkPortalLimit,
  recordPortalLimitFailure,
} from "@/lib/portal-rate-limit";

export const dynamic = "force-dynamic";

const DENY_REASON: Record<string, LoginFailureReason> = {
  NOT_FOUND: "PORTAL_LINK_NOT_FOUND",
  EXPIRED: "PORTAL_LINK_EXPIRED",
  REVOKED: "PORTAL_LINK_REVOKED",
  EXHAUSTED: "PORTAL_LINK_EXHAUSTED",
};

export default async function PortalLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const tr = await getTranslations();
  requirePortalFeature();
  const { token } = await params;

  const h = await headers();
  const device = resolveDeviceContext({ headers: h } as unknown as Request);

  // トークン単位でレート制限（総当たりを止める）。
  if ((await checkPortalLimit("LINK_RESOLVE", token)).locked) {
    return <DeadLink tr={tr} />;
  }

  const resolved = await resolvePortalLink(token);
  if (!resolved.ok) {
    // 形式不正も含めて 1 失敗として数える（形をタダで探らせない）。
    await recordPortalLimitFailure("LINK_RESOLVE", token);
    // 行は在ったが使えない（期限切れ・失効・回数切れ）— 送付状況に試行を残す。
    // レート制限（LINK_RESOLVE）の内側なので、同じトークンで洪水にはならない。
    if (resolved.ref && resolved.reason !== "NOT_FOUND") {
      void recordLinkEvent({
        linkId: resolved.ref.id,
        resourceType: resolved.ref.resourceType,
        docRef: resolved.ref.docRef,
        action:
          resolved.reason === "EXPIRED"
            ? "DENIED_EXPIRED"
            : resolved.reason === "EXHAUSTED"
              ? "DENIED_EXHAUSTED"
              : "DENIED_REVOKED",
        ipAddress: device.ip,
        userAgent: device.userAgent,
      });
    }
    void recordLoginAttempt({
      outcome: "FAILURE",
      method: "PORTAL_LINK",
      reason: DENY_REASON[resolved.reason ?? "NOT_FOUND"] ?? "UNKNOWN",
      device,
    });
    return <DeadLink tr={tr} />;
  }

  const link = resolved.link;
  void recordLinkEvent({
    linkId: link.id,
    resourceType: link.resourceType,
    docRef: link.docRef,
    action: "LINK_OPEN",
    portalAccountId: link.portalAccountId,
    ipAddress: device.ip,
    userAgent: device.userAgent,
  });

  if (link.policy === "LINK_ONLY") {
    // セッションはここでは作れない（Cookie を書けるのは Server Action だけ）。
    // 開く操作は画面側が openLinkOnly を呼んで行う。
    return (
      <Stack gap="md" maw={420} mt="xl" mx="auto">
        <Card padding="lg" radius="md" withBorder>
          <PortalLinkOpenForm token={token} />
        </Card>
      </Stack>
    );
  }

  return (
    <Stack gap="md" maw={420} mt="xl" mx="auto">
      <Title order={3}>{tr("portal.d.identityCheck")}</Title>
      <Card padding="lg" radius="md" withBorder>
        <Stack gap="md">
          <Text c="dimmed" size="sm">
            ご登録のメールアドレス
            {link.boundEmail ? `（${maskEmail(link.boundEmail)}）` : ""}
            へ確認コードを送ります。
          </Text>
          <PortalLinkVerifyForm token={token} />
        </Stack>
      </Card>
    </Stack>
  );
}

function DeadLink({ tr }: { tr: Tr }) {
  return (
    <Stack gap="md" maw={420} mt="xl" mx="auto">
      <Title order={3}>{tr("portal.d.cannotOpenTheLink")}</Title>
      <Alert color="gray" variant="light">
        <Text size="sm">{tr("portal.d.deadLink")}</Text>
      </Alert>
    </Stack>
  );
}
