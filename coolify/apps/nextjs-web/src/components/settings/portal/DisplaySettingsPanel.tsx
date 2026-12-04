"use client";

/**
 * 取引先ポータルでの書類の見せ方（_specs/feature/06-document-dispatch.md §6）。
 *
 * 2 か所で使う:
 *   - XP11 取引先ポータル … 全体 + 書類種別ごと（`kind: "defaults"`）
 *   - MB11 取引先の詳細   … その取引先 × 書類種別ごと（`kind: "partner"`）
 *
 * 決めるのは 2 つ — 状態を見せるか / 番号を社内のものにするか取引先の注文書
 * 番号にするか。どちらも「上の段に従う」を選べ、欄ごとに独立して落ちる。
 * 閲覧で開き、「編集」で入力欄にする（EditablePanel — design.md §10.10）。
 * 画面の「実際の見え方」はサーバーが resolvePortalDisplay で出した値を
 * そのまま描く（ここで解決を再実装しない）。
 */

import { Paper, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  saveDisplayDefaults,
  savePartnerDisplay,
} from "@/app/(dashboard)/integration/portal/display-actions";
import { EditablePanel } from "@/components/ui/EditablePanel";
import { FieldValue } from "@/components/ui/FieldValue";
import { FormActions } from "@/components/ui/shells";
import { useIsMobile } from "@/hooks/useViewport";
import {
  type DisplaySource,
  NUMBER_DISPLAY_MODES,
  type NumberDisplayMode,
} from "@/lib/portal-display-core";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";

interface Value {
  showStatus: boolean | null;
  numberDisplay: NumberDisplayMode | null;
}
type ByType = Record<PortalDocumentType, Value>;

interface ResolvedView {
  showStatus: { value: boolean; source: DisplaySource; bpId?: string };
  numberDisplay: {
    value: NumberDisplayMode;
    source: DisplaySource;
    bpId?: string;
  };
}

export type DisplaySettingsPanelProps = { canEdit: boolean } & (
  | { kind: "defaults"; global: Value; byType: ByType }
  | {
      kind: "partner";
      bpId: string;
      own: ByType;
      effective: Record<PortalDocumentType, ResolvedView>;
    }
);

const INHERIT = "inherit";

function sourceKey(source: DisplaySource, ownBp: boolean): string {
  if (source === "partner") {
    return ownBp
      ? "settings.portalDisplay.sourcePartner"
      : "settings.portalDisplay.sourceParent";
  }
  if (source === "documentType") {
    return "settings.portalDisplay.sourceDocumentType";
  }
  return "settings.portalDisplay.sourceGlobal";
}

export function DisplaySettingsPanel(props: DisplaySettingsPanelProps) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  const statusText = (v: boolean | null) =>
    v == null
      ? tr("settings.portalDisplay.inherit")
      : v
        ? tr("settings.portalDisplay.statusShow")
        : tr("settings.portalDisplay.statusHide");
  const numberText = (v: NumberDisplayMode | null) =>
    v == null
      ? tr("settings.portalDisplay.inherit")
      : tr(`settings.portalDisplay.number.${v}`);

  const pair = (status: string, number: string) => (
    <Stack gap={2}>
      <Text size="sm">
        {tr("settings.portalDisplay.statusLabel")}: {status}
      </Text>
      <Text size="sm">
        {tr("settings.portalDisplay.numberLabel")}: {number}
      </Text>
    </Stack>
  );

  const view =
    props.kind === "defaults" ? (
      <Paper p="md" radius="md" withBorder>
        <SimpleGrid cols={isMobile ? 1 : 3} spacing="md">
          <FieldValue
            label={tr("settings.portalDisplay.allDocuments")}
            value={pair(
              statusText(props.global.showStatus),
              numberText(props.global.numberDisplay),
            )}
          />
          {PORTAL_DOCUMENT_TYPES.map((t) => (
            <FieldValue
              key={t}
              label={portalDocumentLabel(t, tr)}
              value={pair(
                statusText(props.byType[t].showStatus),
                numberText(props.byType[t].numberDisplay),
              )}
            />
          ))}
        </SimpleGrid>
      </Paper>
    ) : (
      <Paper p="md" radius="md" withBorder>
        <SimpleGrid cols={isMobile ? 1 : 2} spacing="md">
          {PORTAL_DOCUMENT_TYPES.map((t) => {
            const eff = props.effective[t];
            const src = (s: { source: DisplaySource; bpId?: string }) =>
              tr(sourceKey(s.source, s.bpId === props.bpId));
            return (
              <FieldValue
                key={t}
                label={portalDocumentLabel(t, tr)}
                value={pair(
                  tr("settings.portalDisplay.effective", {
                    value: statusText(eff.showStatus.value),
                    source: src(eff.showStatus),
                  }),
                  tr("settings.portalDisplay.effective", {
                    value: numberText(eff.numberDisplay.value),
                    source: src(eff.numberDisplay),
                  }),
                )}
              />
            );
          })}
        </SimpleGrid>
      </Paper>
    );

  return (
    <EditablePanel
      canEdit={props.canEdit}
      description={
        <Text c="dimmed" size="xs">
          {props.kind === "defaults"
            ? tr("settings.portalDisplay.defaultsDescription")
            : tr("settings.portalDisplay.partnerDescription")}
        </Text>
      }
      edit={({ close }) => <DisplayEdit {...props} close={close} />}
      title={tr("settings.portalDisplay.title")}
      view={view}
    />
  );
}

function DisplayEdit(props: DisplaySettingsPanelProps & { close: () => void }) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  const [pending, start] = useTransition();
  const [global, setGlobal] = useState<Value>(
    props.kind === "defaults"
      ? props.global
      : { showStatus: null, numberDisplay: null },
  );
  const [byType, setByType] = useState<ByType>(
    props.kind === "defaults" ? props.byType : props.own,
  );

  const statusOptions = (withInherit: boolean) => [
    ...(withInherit
      ? [{ value: INHERIT, label: tr("settings.portalDisplay.inherit") }]
      : []),
    { value: "show", label: tr("settings.portalDisplay.statusShow") },
    { value: "hide", label: tr("settings.portalDisplay.statusHide") },
  ];
  const numberOptions = (withInherit: boolean) => [
    ...(withInherit
      ? [{ value: INHERIT, label: tr("settings.portalDisplay.inherit") }]
      : []),
    ...NUMBER_DISPLAY_MODES.map((m) => ({
      value: m,
      label: tr(`settings.portalDisplay.number.${m}`),
    })),
  ];
  const statusValue = (v: boolean | null) =>
    v == null ? INHERIT : v ? "show" : "hide";
  const toStatus = (v: string | null): boolean | null =>
    v === "show" ? true : v === "hide" ? false : null;
  const toNumber = (v: string | null): NumberDisplayMode | null =>
    (NUMBER_DISPLAY_MODES as readonly string[]).includes(v ?? "")
      ? (v as NumberDisplayMode)
      : null;

  function save() {
    start(async () => {
      let res: Awaited<ReturnType<typeof saveDisplayDefaults>>;
      if (props.kind === "defaults") {
        if (global.showStatus == null || global.numberDisplay == null) return;
        res = await saveDisplayDefaults({
          global: {
            showStatus: global.showStatus,
            numberDisplay: global.numberDisplay,
          },
          byType,
        });
      } else {
        res = await savePartnerDisplay(props.bpId, byType);
      }
      notifications.show(
        res.ok
          ? {
              color: "green",
              message: tr("common.saved"),
              title: tr("common.saved"),
            }
          : { color: "red", message: res.error, title: tr("common.error2") },
      );
      if (res.ok) props.close();
    });
  }

  const block = (
    key: string,
    label: string,
    value: Value,
    onChange: (v: Value) => void,
    withInherit: boolean,
  ) => (
    <Stack gap="xs" key={key}>
      <Text fw={500} size="sm">
        {label}
      </Text>
      <Select
        allowDeselect={false}
        data={statusOptions(withInherit)}
        label={tr("settings.portalDisplay.statusLabel")}
        onChange={(v) => onChange({ ...value, showStatus: toStatus(v) })}
        value={statusValue(value.showStatus)}
      />
      <Select
        allowDeselect={false}
        data={numberOptions(withInherit)}
        label={tr("settings.portalDisplay.numberLabel")}
        onChange={(v) => onChange({ ...value, numberDisplay: toNumber(v) })}
        value={value.numberDisplay ?? INHERIT}
      />
    </Stack>
  );

  return (
    <Paper p="md" radius="md" withBorder>
      <SimpleGrid cols={isMobile ? 1 : 3} mb="md" spacing="lg">
        {props.kind === "defaults" &&
          block(
            "global",
            tr("settings.portalDisplay.allDocuments"),
            global,
            setGlobal,
            false,
          )}
        {PORTAL_DOCUMENT_TYPES.map((t) =>
          block(
            t,
            portalDocumentLabel(t, tr),
            byType[t],
            (v) => setByType((b) => ({ ...b, [t]: v })),
            true,
          ),
        )}
      </SimpleGrid>
      <Text c="dimmed" mb="md" size="xs">
        {tr("settings.portalDisplay.customerRefNote")}
      </Text>
      <FormActions loading={pending} onCancel={props.close} onSave={save} />
    </Paper>
  );
}
