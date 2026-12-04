"use client";

/**
 * 取引先の「書類の送付」タブ — 書類種別ごとの送付方法とメールの扱い
 * （_specs/feature/06-document-dispatch.md §2）。
 *
 * 書類種別ごとに 1 枚、閲覧で開いて「編集」で直す（design.md §10.10）。
 * 規則（方法は 1 つ以上・強制のモードは宛先必須…）は
 * lib/document-dispatch-core.ts validateDispatchSetting がサーバーと同じ判定を持つ。
 */

import {
  Alert,
  Badge,
  Checkbox,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  TagsInput,
  Text,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { saveDispatchSetting } from "@/app/(dashboard)/master/business-partners/dispatch-actions";
import { CancelButton, GhostButton, SaveButton } from "@/components/ui/buttons";
import { EditablePanel } from "@/components/ui/EditablePanel";
import { FieldValue } from "@/components/ui/FieldValue";
import { FormActions } from "@/components/ui/shells";
import { useIsMobile } from "@/hooks/useViewport";
import {
  DISPATCH_METHODS,
  type DispatchMethod,
  EMAIL_MODES,
  type EmailMode,
  validateDispatchSetting,
} from "@/lib/document-dispatch-core";
import type { DispatchSettingView } from "@/lib/document-dispatch-settings";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";

type Settings = Record<PortalDocumentType, DispatchSettingView | null>;

export interface DispatchSettingsPanelProps {
  bpId: string;
  canEdit: boolean;
  own: Settings;
  parent: Settings | null;
}

export function DispatchSettingsPanel(props: DispatchSettingsPanelProps) {
  return (
    <Stack gap="lg">
      {PORTAL_DOCUMENT_TYPES.map((t) => (
        <OneType key={t} type={t} {...props} />
      ))}
    </Stack>
  );
}

function SettingView({
  setting,
  type,
  inheritedFrom,
}: {
  setting: DispatchSettingView | null;
  type: PortalDocumentType;
  inheritedFrom: "parent" | "legacy" | null;
}) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  if (!setting) {
    return (
      <Text c="dimmed" size="sm">
        {type === "quotes"
          ? tr("dispatch.settings.legacyQuotes")
          : tr("dispatch.settings.legacyOther")}
      </Text>
    );
  }
  return (
    <Paper p="md" radius="md" withBorder>
      {inheritedFrom === "parent" && (
        <Text c="dimmed" mb="xs" size="xs">
          {tr("dispatch.settings.inheritedFromParent")}
        </Text>
      )}
      <SimpleGrid cols={isMobile ? 1 : 2} spacing="md">
        <FieldValue
          label={tr("dispatch.settings.methods")}
          value={
            <Group gap={4}>
              {setting.methods.map((m) => (
                <Badge key={m} variant="light">
                  {tr(`dispatch.method.${m}`)}
                </Badge>
              ))}
            </Group>
          }
        />
        {setting.emailMode && (
          <FieldValue
            label={tr("dispatch.settings.emailMode")}
            value={tr(`dispatch.mode.${setting.emailMode}`)}
          />
        )}
        {setting.emailMode && (
          <FieldValue
            label={tr("dispatch.settings.emailTo")}
            value={
              setting.emailTo.length > 0
                ? setting.emailTo.join(", ")
                : tr("dispatch.settings.emailToContacts")
            }
          />
        )}
        {setting.emailMode && setting.emailCc.length > 0 && (
          <FieldValue
            label={tr("dispatch.settings.emailCc")}
            value={setting.emailCc.join(", ")}
          />
        )}
        {setting.emailMode && (
          <FieldValue
            label={tr("dispatch.settings.openTracking")}
            value={
              setting.mailOpenTracking
                ? tr("common.enabled")
                : tr("common.disabled")
            }
          />
        )}
      </SimpleGrid>
    </Paper>
  );
}

function OneType({
  type,
  bpId,
  canEdit,
  own,
  parent,
}: DispatchSettingsPanelProps & { type: PortalDocumentType }) {
  const tr = useTranslations();
  const ownSetting = own[type];
  const parentSetting = parent?.[type] ?? null;
  const effective = ownSetting ?? parentSetting;
  return (
    <EditablePanel
      canEdit={canEdit}
      edit={({ close }) => (
        <SettingEdit
          bpId={bpId}
          close={close}
          hasOwn={ownSetting != null}
          initial={ownSetting ?? parentSetting}
          type={type}
        />
      )}
      title={portalDocumentLabel(type, tr)}
      view={
        <SettingView
          inheritedFrom={
            ownSetting ? null : parentSetting ? "parent" : "legacy"
          }
          setting={effective}
          type={type}
        />
      }
    />
  );
}

function SettingEdit({
  bpId,
  type,
  initial,
  hasOwn,
  close,
}: {
  bpId: string;
  type: PortalDocumentType;
  initial: DispatchSettingView | null;
  hasOwn: boolean;
  close: () => void;
}) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  const [pending, start] = useTransition();
  const [methods, setMethods] = useState<DispatchMethod[]>(
    initial?.methods ?? (type === "quotes" ? ["EMAIL"] : []),
  );
  const [emailMode, setEmailMode] = useState<EmailMode | null>(
    initial?.emailMode ?? (type === "quotes" ? "OPTIONAL" : null),
  );
  const [emailTo, setEmailTo] = useState<string[]>(initial?.emailTo ?? []);
  const [emailCc, setEmailCc] = useState<string[]>(initial?.emailCc ?? []);
  const [tracking, setTracking] = useState(initial?.mailOpenTracking ?? true);

  const hasEmail = methods.includes("EMAIL");
  const issue = validateDispatchSetting({
    methods,
    emailMode: hasEmail ? emailMode : null,
    emailTo,
    emailCc,
  });

  const notify = (ok: boolean, error?: string) =>
    notifications.show(
      ok
        ? {
            color: "green",
            message: tr("common.saved"),
            title: tr("common.saved"),
          }
        : { color: "red", message: error ?? "", title: tr("common.error2") },
    );

  const save = () =>
    start(async () => {
      const r = await saveDispatchSetting(bpId, type, {
        methods,
        emailMode: hasEmail ? emailMode : null,
        emailTo,
        emailCc,
        mailOpenTracking: tracking,
      });
      notify(r.ok, r.ok ? undefined : r.error);
      if (r.ok) close();
    });

  const clear = () =>
    start(async () => {
      const r = await saveDispatchSetting(bpId, type, null);
      notify(r.ok, r.ok ? undefined : r.error);
      if (r.ok) close();
    });

  return (
    <Paper p="md" radius="md" withBorder>
      <Stack gap="md">
        <Checkbox.Group
          label={tr("dispatch.settings.methods")}
          onChange={(v) => {
            const next = v as DispatchMethod[];
            setMethods(next);
            if (next.includes("EMAIL") && !emailMode) setEmailMode("OPTIONAL");
          }}
          value={methods}
          withAsterisk
        >
          <Group gap="lg" mt={4}>
            {DISPATCH_METHODS.map((m) => (
              <Checkbox key={m} label={tr(`dispatch.method.${m}`)} value={m} />
            ))}
          </Group>
        </Checkbox.Group>
        {hasEmail && (
          <SimpleGrid cols={isMobile ? 1 : 2} spacing="md">
            <Select
              allowDeselect={false}
              data={EMAIL_MODES.map((m) => ({
                value: m,
                label: tr(`dispatch.mode.${m}`),
              }))}
              description={tr(`dispatch.modeHint.${emailMode ?? "OPTIONAL"}`)}
              label={tr("dispatch.settings.emailMode")}
              onChange={(v) => setEmailMode((v as EmailMode) ?? "OPTIONAL")}
              value={emailMode}
              withAsterisk
            />
            <Switch
              checked={tracking}
              description={tr("dispatch.settings.openTrackingHint")}
              label={tr("dispatch.settings.openTracking")}
              mt="lg"
              onChange={(e) => setTracking(e.currentTarget.checked)}
            />
            <TagsInput
              description={
                emailMode === "OPTIONAL"
                  ? tr("dispatch.settings.emailToHintOptional")
                  : tr("dispatch.settings.emailToHintForced")
              }
              label={tr("dispatch.settings.emailTo")}
              onChange={setEmailTo}
              splitChars={[",", " ", ";"]}
              value={emailTo}
              withAsterisk={emailMode !== "OPTIONAL"}
            />
            <TagsInput
              description={tr("dispatch.settings.emailCcHint")}
              label={tr("dispatch.settings.emailCc")}
              onChange={setEmailCc}
              splitChars={[",", " ", ";"]}
              value={emailCc}
            />
          </SimpleGrid>
        )}
        {issue && (
          <Alert color="orange" variant="light">
            {tr(`dispatch.settingIssue.${issue}`)}
          </Alert>
        )}
        <FormActions>
          <Group justify="space-between" w="100%" wrap="wrap">
            {hasOwn ? (
              <GhostButton color="red" loading={pending} onClick={clear}>
                {tr("dispatch.settings.clear")}
              </GhostButton>
            ) : (
              <span />
            )}
            <Group gap="xs">
              <CancelButton onClick={close} />
              <SaveButton
                disabled={issue != null}
                loading={pending}
                onClick={save}
                type="button"
              />
            </Group>
          </Group>
        </FormActions>
      </Stack>
    </Paper>
  );
}
