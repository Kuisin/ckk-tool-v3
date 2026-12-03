"use client";

import { Alert, Button, Stack, Text } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { openLinkOnly } from "@/app/(portal)/portal/d/[token]/actions";

/**
 * 「リンクのみ」の書類リンクを開く。
 *
 * 開いたらすぐ書類へ進む（押す手間を足さない）が、進める処理は Server Action —
 * セッションの Cookie はページの描画中には書けない。自動で進めなかったとき
 * （JavaScript が遅い・失敗した）のためにボタンも出す。
 */
export function PortalLinkOpenForm({ token }: { token: string }) {
  const tr = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  function open() {
    setError(null);
    start(async () => {
      const fd = new FormData();
      fd.set("token", token);
      const res = await openLinkOnly(fd);
      if (res.ok) {
        router.replace(res.href);
        return;
      }
      setError(res.error);
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに 1 回だけ（利用回数を二重に数えない）
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    open();
  }, []);

  return (
    <Stack gap="md">
      {error ? (
        <Alert color="red" variant="light">
          <Text size="xs">{error}</Text>
        </Alert>
      ) : null}
      <Button
        disabled={error !== null}
        fullWidth
        loading={pending}
        onClick={open}
      >
        {tr("portal.portalLinkVerifyForm.openTheDocument")}
      </Button>
    </Stack>
  );
}
