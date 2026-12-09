"use client";

/**
 * FingerprintReveal — 端末鍵のフィンガープリントを伏せて出し、「表示」で
 * 確認 → 60 秒だけ見せる（メンテナンス PIN と同じ見せ方）。
 *
 * 値は画面の初期データに載せない（KioskDeviceRow は keyBound だけを持つ）。
 * 表示のたびに revealDeviceFingerprint を通るので、誰がいつ見たかは監査ログに残る。
 */

import { Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconEye } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { revealDeviceFingerprint } from "@/app/(dashboard)/kiosk/devices/actions";
import { SecondaryButton } from "@/components/ui/buttons";
import { ConfirmModal } from "@/components/ui/modals";

const VISIBLE_MS = 60_000;

export function FingerprintReveal({
  deviceId,
  keyBound,
}: {
  deviceId: string;
  keyBound: boolean;
}) {
  const tr = useTranslations();
  const [isPending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [value, setValue] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!keyBound) return <>{tr("settings.kiosk.unbound")}</>;

  const reveal = () => {
    startTransition(async () => {
      const result = await revealDeviceFingerprint(deviceId);
      if (!result.ok) {
        notifications.show({
          title: tr("common.error2"),
          message: result.error,
          color: "red",
        });
        return;
      }
      setValue(result.data.fingerprint);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setValue(null), VISIBLE_MS);
    });
  };

  return (
    <>
      <Group gap="xs" wrap="nowrap">
        <Text ff="monospace" size="xs" style={{ wordBreak: "break-all" }}>
          {value ?? "••••••"}
        </Text>
        {value == null && (
          <SecondaryButton
            leftSection={<IconEye size={14} />}
            loading={isPending}
            onClick={() => setConfirm(true)}
            size="xs"
          >
            {tr("common.display")}
          </SecondaryButton>
        )}
      </Group>
      <ConfirmModal
        confirmColor="blue"
        confirmLabel={tr("common.display")}
        loading={isPending}
        message={tr("settings.kiosk.revealFingerprintMessage")}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          reveal();
          setConfirm(false);
        }}
        opened={confirm}
        title={tr("settings.kiosk.revealFingerprintTitle")}
      />
    </>
  );
}
