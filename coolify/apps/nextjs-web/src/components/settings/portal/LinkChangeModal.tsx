"use client";

/**
 * 社外アクセス（書類リンク）の期限の延長・短縮・削除を申請するダイアログ
 * （_specs/feature/06-document-dispatch.md §4）。
 *
 * どこから開いても同じもの（XP11 のリンク一覧・アカウント詳細・書類の
 * 「ポータル共有」と「送付」）。規則は lib/portal-link-changes-core.ts が
 * サーバーと同じ判定を持つ。承認設定に段が無ければ申請と同時に当たり、
 * 削除は申請の時点でリンクが止まる。
 */

import { Alert, Group, Stack, Text, Textarea } from "@mantine/core";
import { DateTimePicker } from "@mantine/dates";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  rejectPortalLinkChange,
  requestPortalLinkChange,
} from "@/app/(dashboard)/integration/portal/link-change-actions";
import {
  CancelButton,
  DangerButton,
  PrimaryButton,
} from "@/components/ui/buttons";
import {
  type LinkChangeKind,
  latestExtension,
  linkChangeIssue,
} from "@/lib/portal-link-changes-core";

function LinkChangeForm({
  linkId,
  kind,
  currentExpiresAt,
  onDone,
}: {
  linkId: string;
  kind: LinkChangeKind;
  currentExpiresAt: string;
  onDone?: () => void;
}) {
  const tr = useTranslations();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState<string | null>(null);
  const now = new Date();
  const current = new Date(currentExpiresAt);
  const issue = linkChangeIssue(
    kind,
    { expiresAt: current, revokedAt: null, suspendedAt: null },
    kind === "DELETE" || !expiry ? null : new Date(expiry),
    reason,
    now,
  );

  const submit = () =>
    start(async () => {
      const r = await requestPortalLinkChange({
        linkId,
        kind,
        newExpiresAt:
          kind === "DELETE" || !expiry ? null : new Date(expiry).toISOString(),
        reason,
      });
      notifications.show(
        r.ok
          ? {
              color: "green",
              title: tr("common.completed"),
              message: r.data.applied
                ? tr(`portalLinkChange.applied.${kind}`)
                : tr("portalLinkChange.requested"),
            }
          : { color: "red", title: tr("common.error2"), message: r.error },
      );
      if (r.ok) {
        modals.closeAll();
        onDone?.();
      }
    });

  return (
    <Stack gap="sm">
      <Text c="dimmed" size="sm">
        {tr(`portalLinkChange.explain.${kind}`)}
      </Text>
      {kind !== "DELETE" && (
        <DateTimePicker
          label={tr("portalLinkChange.newExpiry")}
          maxDate={kind === "EXTEND" ? latestExtension(now) : current}
          minDate={kind === "EXTEND" ? current : now}
          onChange={(v) => setExpiry(v ? String(v) : null)}
          value={expiry}
          valueFormat="YYYY/MM/DD HH:mm"
          withAsterisk
        />
      )}
      <Textarea
        autosize
        label={tr("common.reason")}
        minRows={2}
        onChange={(e) => setReason(e.currentTarget.value)}
        value={reason}
        withAsterisk
      />
      {issue && issue !== "reasonRequired" && issue !== "expiryRequired" && (
        <Alert color="orange" variant="light">
          {tr(`portalLinkChange.issue.${issue}`)}
        </Alert>
      )}
      <Group gap="xs" justify="flex-end">
        <CancelButton onClick={() => modals.closeAll()} />
        {kind === "DELETE" ? (
          <DangerButton
            disabled={issue != null}
            loading={pending}
            onClick={submit}
          >
            {tr("portalLinkChange.submit.DELETE")}
          </DangerButton>
        ) : (
          <PrimaryButton
            disabled={issue != null}
            loading={pending}
            onClick={submit}
          >
            {tr(`portalLinkChange.submit.${kind}`)}
          </PrimaryButton>
        )}
      </Group>
    </Stack>
  );
}

/** 申請ダイアログを開く。`tr` は呼び出し側の useTranslations()。 */
export function openLinkChangeModal(input: {
  tr: ReturnType<typeof useTranslations>;
  linkId: string;
  kind: LinkChangeKind;
  currentExpiresAt: string | Date;
  onDone?: () => void;
}): void {
  modals.open({
    title: input.tr(`portalLinkChange.title.${input.kind}`),
    children: (
      <LinkChangeForm
        currentExpiresAt={new Date(input.currentExpiresAt).toISOString()}
        kind={input.kind}
        linkId={input.linkId}
        onDone={input.onDone}
      />
    ),
  });
}

function RejectForm({
  changeId,
  onDone,
}: {
  changeId: string;
  onDone?: () => void;
}) {
  const tr = useTranslations();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const submit = () =>
    start(async () => {
      const r = await rejectPortalLinkChange(changeId, reason);
      notifications.show(
        r.ok
          ? {
              color: "green",
              title: tr("common.completed"),
              message: tr("portalLinkChange.rejected"),
            }
          : { color: "red", title: tr("common.error2"), message: r.error },
      );
      if (r.ok) {
        modals.closeAll();
        onDone?.();
      }
    });
  return (
    <Stack gap="sm">
      <Textarea
        autosize
        label={tr("common.reason")}
        minRows={2}
        onChange={(e) => setReason(e.currentTarget.value)}
        value={reason}
        withAsterisk
      />
      <Group gap="xs" justify="flex-end">
        <CancelButton onClick={() => modals.closeAll()} />
        <DangerButton
          disabled={!reason.trim()}
          loading={pending}
          onClick={submit}
        >
          {tr("common.sendBack")}
        </DangerButton>
      </Group>
    </Stack>
  );
}

/** 差し戻しのダイアログ（理由必須）。 */
export function openRejectLinkChangeModal(input: {
  tr: ReturnType<typeof useTranslations>;
  changeId: string;
  onDone?: () => void;
}): void {
  modals.open({
    title: input.tr("portalLinkChange.rejectTitle"),
    children: <RejectForm changeId={input.changeId} onDone={input.onDone} />,
  });
}
