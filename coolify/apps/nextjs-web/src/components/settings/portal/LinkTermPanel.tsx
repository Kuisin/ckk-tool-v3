"use client";

/**
 * 社外アクセスの有効期限の既定（_specs/feature/06-document-dispatch.md §1）。
 *
 * 2 か所で使う:
 *   - XP11 取引先ポータル … 全体 + 書類種別ごと（`kind: "defaults"`）
 *   - MB11 取引先の詳細   … その取引先 × 書類種別ごと（`kind: "partner"`）
 *
 * 閲覧で開き、「編集」で入力欄にする（EditablePanel — design.md §10.10）。
 * 空欄 = 設定しない = 上の段に従う。全体だけは空にできない。
 * 画面に出す「実際に使われる日数」はサーバーが resolveLinkTermDays で
 * 出した値をそのまま描く（ここで解決を再実装しない）。
 */

import { NumberInput, Paper, SimpleGrid, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  saveLinkTermDefaults,
  savePartnerLinkTerms,
} from "@/app/(dashboard)/integration/portal/link-terms-actions";
import { EditablePanel } from "@/components/ui/EditablePanel";
import { FieldValue } from "@/components/ui/FieldValue";
import { FormActions } from "@/components/ui/shells";
import { useIsMobile } from "@/hooks/useViewport";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";
import {
  LINK_TERM_MAX_DAYS,
  LINK_TERM_MIN_DAYS,
  type LinkTermSource,
} from "@/lib/portal-link-term-core";

type ByType = Record<PortalDocumentType, number | null>;

export type LinkTermPanelProps = { canEdit: boolean } & (
  | { kind: "defaults"; global: number; byType: ByType }
  | {
      kind: "partner";
      bpId: string;
      own: ByType;
      effective: Record<
        PortalDocumentType,
        { days: number; source: LinkTermSource; bpId?: string }
      >;
    }
);

function sourceKey(source: LinkTermSource, ownBp: boolean): string {
  if (source === "partner") {
    return ownBp
      ? "settings.portalLinkTerms.sourcePartner"
      : "settings.portalLinkTerms.sourceParent";
  }
  if (source === "documentType") {
    return "settings.portalLinkTerms.sourceDocumentType";
  }
  return "settings.portalLinkTerms.sourceGlobal";
}

export function LinkTermPanel(props: LinkTermPanelProps) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  const daysText = (d: number) =>
    tr("settings.portalLinkTerms.days", { days: d });

  const view =
    props.kind === "defaults" ? (
      <Paper p="md" radius="md" withBorder>
        <SimpleGrid cols={isMobile ? 1 : 3} spacing="md">
          <FieldValue
            label={tr("settings.portalLinkTerms.allDocuments")}
            value={daysText(props.global)}
          />
          {PORTAL_DOCUMENT_TYPES.map((t) => {
            const v = props.byType[t];
            return (
              <FieldValue
                key={t}
                label={portalDocumentLabel(t, tr)}
                value={
                  v == null
                    ? tr("settings.portalLinkTerms.followGlobal", {
                        days: props.global,
                      })
                    : daysText(v)
                }
              />
            );
          })}
        </SimpleGrid>
      </Paper>
    ) : (
      <Paper p="md" radius="md" withBorder>
        <SimpleGrid cols={isMobile ? 1 : 2} spacing="md">
          {PORTAL_DOCUMENT_TYPES.map((t) => {
            const eff = props.effective[t];
            return (
              <FieldValue
                key={t}
                label={portalDocumentLabel(t, tr)}
                value={tr("settings.portalLinkTerms.effectiveDays", {
                  days: eff.days,
                  source: tr(sourceKey(eff.source, eff.bpId === props.bpId)),
                })}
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
            ? tr("settings.portalLinkTerms.defaultsDescription")
            : tr("settings.portalLinkTerms.partnerDescription")}
        </Text>
      }
      edit={({ close }) => <LinkTermEdit {...props} close={close} />}
      title={tr("settings.portalLinkTerms.title")}
      view={view}
    />
  );
}

function LinkTermEdit(props: LinkTermPanelProps & { close: () => void }) {
  const tr = useTranslations();
  const isMobile = useIsMobile();
  const [pending, start] = useTransition();
  const [global, setGlobal] = useState<number | null>(
    props.kind === "defaults" ? props.global : null,
  );
  const [byType, setByType] = useState<ByType>(
    props.kind === "defaults" ? props.byType : props.own,
  );

  const toDays = (v: string | number): number | null =>
    v === "" || v == null ? null : Number(v);

  const placeholder =
    props.kind === "defaults"
      ? tr("settings.portalLinkTerms.followGlobal", { days: global ?? "—" })
      : tr("settings.portalLinkTerms.followDefault");

  function save() {
    start(async () => {
      const res =
        props.kind === "defaults"
          ? await saveLinkTermDefaults({ global: global ?? 0, byType })
          : await savePartnerLinkTerms(props.bpId, byType);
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

  const common = {
    allowDecimal: false,
    max: LINK_TERM_MAX_DAYS,
    min: LINK_TERM_MIN_DAYS,
    suffix: tr("settings.portalLinkTerms.daysSuffix"),
  };

  return (
    <Paper p="md" radius="md" withBorder>
      <SimpleGrid cols={isMobile ? 1 : 3} mb="md" spacing="md">
        {props.kind === "defaults" && (
          <NumberInput
            {...common}
            label={tr("settings.portalLinkTerms.allDocuments")}
            onChange={(v) => setGlobal(toDays(v))}
            value={global ?? ""}
            withAsterisk
          />
        )}
        {PORTAL_DOCUMENT_TYPES.map((t) => (
          <NumberInput
            {...common}
            key={t}
            label={portalDocumentLabel(t, tr)}
            onChange={(v) => setByType((b) => ({ ...b, [t]: toDays(v) }))}
            placeholder={placeholder}
            value={byType[t] ?? ""}
          />
        ))}
      </SimpleGrid>
      <FormActions
        disabled={props.kind === "defaults" && global == null}
        loading={pending}
        onCancel={props.close}
        onSave={save}
      />
    </Paper>
  );
}
