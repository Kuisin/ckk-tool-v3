"use client";

/**
 * 専用ボット（GitHub App）— GB11「GitHub 連携」の上段。
 *
 * 作成はマニフェスト方式: 「専用ボットを作成」で GitHub の作成画面へ中身を
 * 埋めて送り（名前は GitHub 側でも変えられる）、作成されると GitHub が資格情報を
 * アプリへ直接返す。続けてインストール画面でリポジトリを選ぶと、戻ってきた
 * 時点で連携が有効になる。鍵やトークンを人が書き写す場面は無い。
 */

import {
  Anchor,
  Badge,
  Group,
  Radio,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconBrandGithub, IconRobot } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  disconnectGithubApp,
  startGithubAppCreation,
} from "@/app/(dashboard)/general/bug-reports/actions";
import {
  GhostButton,
  PrimaryButton,
  SecondaryButton,
} from "@/components/ui/buttons";
import { ModalShell, openConfirm } from "@/components/ui/modals";
import type { BugReportSettingsView } from "@/lib/bug-report-settings";

/** GitHub の作成画面へマニフェストを POST する（フォームを組んで送るだけ）。 */
function postManifest(actionUrl: string, manifest: string): void {
  const form = document.createElement("form");
  form.method = "post";
  form.action = actionUrl;
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "manifest";
  input.value = manifest;
  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();
}

function CreateBotModal({
  opened,
  onClose,
  defaultName,
}: {
  opened: boolean;
  onClose: () => void;
  defaultName: string;
}) {
  const tr = useTranslations();
  const [name, setName] = useState(defaultName);
  const [ownerKind, setOwnerKind] = useState<"user" | "org">("user");
  const [org, setOrg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await startGithubAppCreation({
        name,
        org: ownerKind === "org" ? org : "",
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      postManifest(res.data.actionUrl, res.data.manifest);
    });
  };

  return (
    <ModalShell
      confirmDisabled={!name.trim() || (ownerKind === "org" && !org.trim())}
      confirmLabel={tr("general.bugReports.bot.openGithub")}
      loading={isPending}
      onClose={onClose}
      onConfirm={submit}
      opened={opened}
      title={tr("general.bugReports.bot.createTitle")}
    >
      <Stack gap="sm">
        <Text size="sm">{tr("general.bugReports.bot.createIntro")}</Text>
        {error && (
          <Text c="red" size="sm">
            {error}
          </Text>
        )}
        <TextInput
          description={tr("general.bugReports.bot.nameHelp")}
          label={tr("general.bugReports.bot.name")}
          maxLength={34}
          onChange={(e) => setName(e.currentTarget.value)}
          value={name}
          withAsterisk
        />
        <Radio.Group
          label={tr("general.bugReports.bot.owner")}
          onChange={(v) => setOwnerKind(v as "user" | "org")}
          value={ownerKind}
        >
          <Stack gap={6} mt={4}>
            <Radio
              label={tr("general.bugReports.bot.ownerUser")}
              value="user"
            />
            <Radio label={tr("general.bugReports.bot.ownerOrg")} value="org" />
          </Stack>
        </Radio.Group>
        {ownerKind === "org" && (
          <TextInput
            label={tr("general.bugReports.bot.orgName")}
            onChange={(e) => setOrg(e.currentTarget.value)}
            placeholder="my-org"
            value={org}
            withAsterisk
          />
        )}
      </Stack>
    </ModalShell>
  );
}

export function GithubBotPanel({
  initial,
  defaultAppName,
}: {
  initial: BugReportSettingsView;
  defaultAppName: string;
}) {
  const tr = useTranslations();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const app = initial.app;
  const installUrl = app
    ? `https://github.com/apps/${encodeURIComponent(app.slug)}/installations/new`
    : "";

  const disconnect = () =>
    openConfirm({
      title: tr("general.bugReports.bot.disconnectTitle"),
      message: tr("general.bugReports.bot.disconnectMessage"),
      confirmLabel: tr("general.bugReports.bot.disconnect"),
      onConfirm: () =>
        startTransition(async () => {
          const res = await disconnectGithubApp();
          if (!res.ok) {
            notifications.show({
              title: tr("common.error"),
              message: res.error,
              color: "red",
            });
            return;
          }
          router.refresh();
        }),
    });

  return (
    <Stack gap="xs">
      <Group gap="xs">
        <IconRobot size={18} />
        <Text fw={600} size="sm">
          {tr("general.bugReports.bot.title")}
        </Text>
        {app ? (
          initial.installed ? (
            <Badge color="green" variant="light">
              {tr("general.bugReports.bot.connected")}
            </Badge>
          ) : (
            <Badge color="orange" variant="light">
              {tr("general.bugReports.bot.notInstalled")}
            </Badge>
          )
        ) : (
          <Badge color="gray" variant="light">
            {tr("general.bugReports.bot.none")}
          </Badge>
        )}
      </Group>

      {!app ? (
        <>
          <Text c="dimmed" size="sm">
            {tr("general.bugReports.bot.noneDescription")}
          </Text>
          <Group>
            <PrimaryButton
              leftSection={<IconBrandGithub size={16} />}
              onClick={() => setCreating(true)}
            >
              {tr("general.bugReports.bot.create")}
            </PrimaryButton>
          </Group>
        </>
      ) : (
        <>
          <Text size="sm">
            <Anchor
              href={app.htmlUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              {app.name}
            </Anchor>{" "}
            <Text c="dimmed" component="span" ff="mono" size="xs">
              {app.slug}[bot]
            </Text>
          </Text>
          <Text c="dimmed" size="sm">
            {initial.installed
              ? tr("general.bugReports.bot.connectedDescription", {
                  bot: `${app.slug}[bot]`,
                })
              : tr("general.bugReports.bot.notInstalledDescription")}
          </Text>
          <Group gap="xs">
            {initial.installed ? (
              <SecondaryButton href={installUrl}>
                {tr("general.bugReports.bot.changeRepos")}
              </SecondaryButton>
            ) : (
              <PrimaryButton href={installUrl}>
                {tr("general.bugReports.bot.install")}
              </PrimaryButton>
            )}
            <GhostButton color="red" loading={isPending} onClick={disconnect}>
              {tr("general.bugReports.bot.disconnect")}
            </GhostButton>
          </Group>
        </>
      )}

      {creating && (
        <CreateBotModal
          defaultName={defaultAppName}
          onClose={() => setCreating(false)}
          opened={creating}
        />
      )}
    </Stack>
  );
}
