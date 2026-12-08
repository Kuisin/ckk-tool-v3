"use client";

/**
 * GitHub 連携（GB11 の管理者向け節。system:UPDATE）— バグ報告を Issue として
 * 登録する先のリポジトリとトークン。既定は閲覧、編集は「編集」から
 * （design.md §10.10）。トークンは状態と下 4 桁しか画面に来ない。
 */

import {
  Alert,
  Checkbox,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconCheck,
  IconPlugConnected,
  IconX,
} from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  type ConnectionTestResult,
  testBugReportConnection,
  updateBugReportSettings,
} from "@/app/(dashboard)/general/bug-reports/actions";
import { SecondaryButton } from "@/components/ui/buttons";
import { EditablePanel } from "@/components/ui/EditablePanel";
import { FieldValue } from "@/components/ui/FieldValue";
import { FormActions, SummaryGrid } from "@/components/ui/shells";
import type { BugReportSettingsView } from "@/lib/bug-report-settings";
import { GithubBotPanel } from "./GithubBotPanel";

type Tr = ReturnType<typeof useTranslations>;

function hasToken(v: BugReportSettingsView): boolean {
  return v.tokenStatus === "set" || v.tokenStatus === "rotate-pending";
}

function tokenAlert(v: BugReportSettingsView, tr: Tr): string | null {
  switch (v.tokenStatus) {
    case "undecryptable":
      return tr("general.bugReports.tokenUndecryptable");
    case "no-key":
      return tr("general.bugReports.noEncryptionKey", {
        keyEnv: v.encryptionKeyEnv,
      });
    case "rotate-pending":
      return tr("general.bugReports.keyRotated");
    default:
      return null;
  }
}

function tokenText(v: BugReportSettingsView, tr: Tr): string {
  return hasToken(v)
    ? tr("general.bugReports.tokenMasked", { last4: v.tokenLast4 ?? "" })
    : tr("common.notSet2");
}

function SettingsView({ initial }: { initial: BugReportSettingsView }) {
  const tr = useTranslations();
  const alert = tokenAlert(initial, tr);
  return (
    <Stack gap="sm">
      {alert && (
        <Alert color="orange" icon={<IconAlertTriangle size={16} />}>
          {alert}
        </Alert>
      )}
      <SummaryGrid>
        <FieldValue
          label={tr("general.bugReports.status")}
          value={
            initial.enabled
              ? tr("general.bugReports.enabled")
              : tr("general.bugReports.disabled")
          }
        />
        <FieldValue
          label={tr("general.bugReports.repo")}
          value={initial.repo || tr("common.notSet2")}
        />
        <FieldValue
          label={tr("general.bugReports.method")}
          value={
            initial.method === "app" && initial.app
              ? tr("general.bugReports.methodApp", {
                  bot: `${initial.app.slug}[bot]`,
                })
              : initial.method === "token"
                ? tr("general.bugReports.methodToken")
                : tr("common.notSet2")
          }
        />
        <FieldValue
          label={tr("general.bugReports.token")}
          value={tokenText(initial, tr)}
        />
      </SummaryGrid>
    </Stack>
  );
}

function TestResult({ result }: { result: ConnectionTestResult }) {
  const tr = useTranslations();
  const ok = result.ok && result.hasIssues;
  const message = !result.ok
    ? result.status === null
      ? tr("general.bugReports.testUnreachable")
      : tr("general.bugReports.testFailed", { status: result.status })
    : result.hasIssues
      ? tr("general.bugReports.testOk", { repo: result.fullName })
      : tr("general.bugReports.testIssuesDisabled", { repo: result.fullName });
  return (
    <Group gap="xs" wrap="nowrap">
      {ok ? (
        <IconCheck color="var(--mantine-color-green-6)" size={16} />
      ) : (
        <IconX color="var(--mantine-color-red-6)" size={16} />
      )}
      <Text c={ok ? undefined : "red"} size="sm">
        {message}
      </Text>
    </Group>
  );
}

function SettingsEditor({
  initial,
  onDone,
}: {
  initial: BugReportSettingsView;
  onDone: () => void;
}) {
  const tr = useTranslations();
  const [repo, setRepo] = useState(initial.repo);
  const [token, setToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probe, setProbe] = useState<ConnectionTestResult | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isTesting, startTest] = useTransition();
  const stored = hasToken(initial);

  const payload = () => ({ repo, token, clearToken });

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await updateBugReportSettings(payload());
      if (!res.ok) {
        setError(res.error);
        return;
      }
      notifications.show({
        title: tr("common.saved"),
        message: tr("general.bugReports.settingsSaved"),
        color: "green",
      });
      onDone();
    });
  };

  const test = () => {
    setError(null);
    setProbe(null);
    startTest(async () => {
      const res = await testBugReportConnection(payload());
      if (res.ok) setProbe(res.data);
      else setError(res.error);
    });
  };

  return (
    <Stack gap="sm">
      {error && (
        <Alert color="red" icon={<IconAlertTriangle size={16} />}>
          {error}
        </Alert>
      )}
      {!initial.encryptionKeyPresent && (
        <Alert color="red" icon={<IconAlertTriangle size={16} />}>
          {tr("general.bugReports.noEncryptionKey", {
            keyEnv: initial.encryptionKeyEnv,
          })}
        </Alert>
      )}
      <TextInput
        description={tr("general.bugReports.repoHelp")}
        label={tr("general.bugReports.repo")}
        onChange={(e) => setRepo(e.currentTarget.value)}
        placeholder="owner/repo"
        value={repo}
        withAsterisk
      />
      <PasswordInput
        description={
          stored
            ? tr("general.bugReports.tokenMasked", {
                last4: initial.tokenLast4 ?? "",
              })
            : tr("general.bugReports.tokenHelp")
        }
        disabled={clearToken}
        label={tr("general.bugReports.token")}
        onChange={(e) => setToken(e.currentTarget.value)}
        placeholder={
          stored
            ? tr("general.bugReports.enterOnlyToChange")
            : tr("general.bugReports.pasteToken")
        }
        value={token}
      />
      {stored && (
        <Checkbox
          checked={clearToken}
          label={tr("general.bugReports.clearToken")}
          onChange={(e) => setClearToken(e.currentTarget.checked)}
        />
      )}
      <Group gap="sm">
        <SecondaryButton
          leftSection={<IconPlugConnected size={16} />}
          loading={isTesting}
          onClick={test}
        >
          {tr("general.bugReports.testConnection")}
        </SecondaryButton>
      </Group>
      {probe && <TestResult result={probe} />}
      <FormActions loading={isPending} onCancel={onDone} onSave={save} />
    </Stack>
  );
}

export function BugReportGithubSettings({
  initial,
  defaultAppName,
}: {
  initial: BugReportSettingsView;
  defaultAppName: string;
}) {
  const tr = useTranslations();
  return (
    <Paper p="md" radius="md" withBorder>
      <Stack gap="md">
        <EditablePanel
          canEdit
          description={tr("general.bugReports.githubDescription")}
          edit={({ close }) => (
            <SettingsEditor initial={initial} onDone={close} />
          )}
          title={tr("general.bugReports.githubTitle")}
          view={<SettingsView initial={initial} />}
        />
        <GithubBotPanel defaultAppName={defaultAppName} initial={initial} />
      </Stack>
    </Paper>
  );
}
