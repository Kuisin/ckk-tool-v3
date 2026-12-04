"use client";

/**
 * 「案内メール」— 取引先の担当者へ、ポータルの入り方をメールで送る
 * （lib/portal-invite.ts）。案内 PDF と同じ中身で、確認コードは載せない。
 * 送る前に宛先（伏せ字）を確かめる。
 */

import { Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconMailForward } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { sendPortalInvite } from "@/app/(dashboard)/integration/portal/actions";
import { SecondaryButton } from "@/components/ui/buttons";

export function PortalInviteButton({
  accountId,
  maskedEmail,
  compact = false,
  fullWidth = false,
}: {
  accountId: string;
  maskedEmail: string;
  compact?: boolean;
  fullWidth?: boolean;
}) {
  const tr = useTranslations();
  const [loading, setLoading] = useState(false);

  const send = async () => {
    setLoading(true);
    const r = await sendPortalInvite(accountId);
    setLoading(false);
    notifications.show(
      r.ok
        ? {
            color: "green",
            title: tr("portalInvite.sentTitle"),
            message: tr("portalInvite.sent", { email: r.data.to }),
          }
        : {
            color: "orange",
            title: tr("portalInvite.failedTitle"),
            message: r.error,
          },
    );
  };

  return (
    <SecondaryButton
      fullWidth={fullWidth}
      leftSection={<IconMailForward size={14} />}
      loading={loading}
      onClick={() =>
        modals.openConfirmModal({
          title: tr("portalInvite.confirmTitle"),
          children: (
            <Text size="sm">
              {tr("portalInvite.confirmBody", { email: maskedEmail })}
            </Text>
          ),
          labels: {
            confirm: tr("portalInvite.send"),
            cancel: tr("common.cancel"),
          },
          onConfirm: () => void send(),
        })
      }
      size={compact ? "compact-xs" : "compact-sm"}
    >
      {tr("portalInvite.button")}
    </SecondaryButton>
  );
}
