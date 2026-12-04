"use client";

/**
 * ポータルアカウントの「担当者名を変更」「メールアドレスを変更」。
 *
 * メールアドレスの変更は特権操作（portal_admin.change_email — 確認コードの
 * 届く先が変わる = アカウントを渡すのと同じ）。承認が無ければボタンは押せるが
 * サーバーが理由つきで断る — 画面の `canChangeEmail` はボタンの説明を出し分ける
 * だけ（判定はサーバーの useElevation）。
 */

import { Alert, Group, Stack, Textarea, TextInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconEdit, IconMail } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  changePortalAccountEmail,
  updatePortalAccountName,
} from "@/app/(dashboard)/integration/portal/actions";
import {
  CancelButton,
  PrimaryButton,
  SecondaryButton,
} from "@/components/ui/buttons";

type Tr = ReturnType<typeof useTranslations>;

function NameForm({
  accountId,
  current,
  onDone,
}: {
  accountId: string;
  current: string;
  onDone: () => void;
}) {
  const tr = useTranslations();
  const [name, setName] = useState(current);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await updatePortalAccountName(accountId, name);
      notifications.show(
        r.ok
          ? {
              color: "green",
              title: tr("common.completed"),
              message: tr("settings.portalAccountEdit.nameSaved"),
            }
          : { color: "red", title: tr("common.error2"), message: r.error },
      );
      if (r.ok) {
        modals.closeAll();
        onDone();
      }
    });
  return (
    <Stack gap="sm">
      <TextInput
        label={tr("common.contactName")}
        onChange={(e) => setName(e.currentTarget.value)}
        value={name}
        withAsterisk
      />
      <Group gap="xs" justify="flex-end">
        <CancelButton onClick={() => modals.closeAll()} />
        <PrimaryButton
          disabled={!name.trim() || name.trim() === current}
          loading={pending}
          onClick={save}
        >
          {tr("common.save")}
        </PrimaryButton>
      </Group>
    </Stack>
  );
}

function EmailForm({
  accountId,
  canChangeEmail,
  onDone,
}: {
  accountId: string;
  canChangeEmail: boolean;
  onDone: () => void;
}) {
  const tr = useTranslations();
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await changePortalAccountEmail(accountId, email, reason);
      notifications.show(
        r.ok
          ? {
              color: "green",
              title: tr("common.completed"),
              message: r.data.notified
                ? tr("settings.portalAccountEdit.emailChangedNotified")
                : tr("settings.portalAccountEdit.emailChanged"),
            }
          : { color: "red", title: tr("common.error2"), message: r.error },
      );
      if (r.ok) {
        modals.closeAll();
        onDone();
      }
    });
  return (
    <Stack gap="sm">
      <Alert color={canChangeEmail ? "blue" : "orange"} variant="light">
        {canChangeEmail
          ? tr("settings.portalAccountEdit.changeEmailHint")
          : tr("settings.portalAccountEdit.needsApproval")}
      </Alert>
      <TextInput
        label={tr("settings.portalAccountEdit.newEmail")}
        onChange={(e) => setEmail(e.currentTarget.value)}
        type="email"
        value={email}
        withAsterisk
      />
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
        <PrimaryButton
          disabled={!email.trim() || !reason.trim()}
          loading={pending}
          onClick={save}
        >
          {tr("settings.portalAccountEdit.changeEmail")}
        </PrimaryButton>
      </Group>
    </Stack>
  );
}

export function PortalAccountEditButtons({
  accountId,
  displayName,
  canChangeEmail,
}: {
  accountId: string;
  displayName: string;
  canChangeEmail: boolean;
}) {
  const tr: Tr = useTranslations();
  const router = useRouter();
  const done = () => router.refresh();
  return (
    <Group gap="xs" mt="md" wrap="wrap">
      <SecondaryButton
        leftSection={<IconEdit size={14} />}
        onClick={() =>
          modals.open({
            title: tr("settings.portalAccountEdit.editName"),
            children: (
              <NameForm
                accountId={accountId}
                current={displayName}
                onDone={done}
              />
            ),
          })
        }
        size="compact-sm"
      >
        {tr("settings.portalAccountEdit.editName")}
      </SecondaryButton>
      <SecondaryButton
        leftSection={<IconMail size={14} />}
        onClick={() =>
          modals.open({
            title: tr("settings.portalAccountEdit.changeEmail"),
            children: (
              <EmailForm
                accountId={accountId}
                canChangeEmail={canChangeEmail}
                onDone={done}
              />
            ),
          })
        }
        size="compact-sm"
      >
        {tr("settings.portalAccountEdit.changeEmail")}
      </SecondaryButton>
    </Group>
  );
}
