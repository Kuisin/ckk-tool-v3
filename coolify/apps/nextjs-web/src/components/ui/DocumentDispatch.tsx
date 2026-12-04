"use client";

/**
 * 書類の送付（_specs/feature/06-document-dispatch.md §2）— 画面側の部品。
 *
 *   DispatchSection     … 発行ダイアログの中の「送付」欄（4 書類共通）
 *   runDispatchAfterIssue … 発行が通ったあとに、選んだ送付を実行する
 *   DocumentDispatchPanel … 詳細画面の「送付」タブ（状況・メールで送付・済みにする）
 *   DispatchActionCard  … 必要な送付が残っているときに詳細の最上部へ出すカード
 *
 * どれも状態をサーバー（previewDispatch）から読む。「発行してよいか」「送付済みに
 * してよいか」の判定はサーバーが持ち、ここは描くだけ。
 */

import {
  Alert,
  Badge,
  Checkbox,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Timeline,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconMailForward, IconSend } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  type DispatchPreview,
  listDispatchTimeline,
  markDispatched,
  previewDispatch,
  sendDocumentEmail,
} from "@/app/(dashboard)/_shared/dispatch-actions";
import {
  approvePortalLinkChange,
  cancelPortalLinkChange,
} from "@/app/(dashboard)/integration/portal/link-change-actions";
import { useFormat } from "@/components/layout/PreferencesProvider";
import {
  openLinkChangeModal,
  openRejectLinkChangeModal,
} from "@/components/settings/portal/LinkChangeModal";
import { ActionCard } from "@/components/ui/ActionCard";
import { SecondaryButton } from "@/components/ui/buttons";
import { DISPATCH_STAGE_COLOR } from "@/lib/dispatch-status-core";
import type { DispatchTimeline } from "@/lib/document-dispatch";
import type { DispatchMethod } from "@/lib/document-dispatch-core";
import type { PortalDocumentType } from "@/lib/portal-documents-core";

type Tr = ReturnType<typeof useTranslations>;

/** 発行ダイアログで選んだ送付。 */
export interface DispatchChoice {
  sendMail: boolean;
  mark: ("POST" | "FAX")[];
  /** 発行そのものを止める（発行時に必須のメールが送れない）。 */
  blockIssue: boolean;
}

export const NO_DISPATCH: DispatchChoice = {
  sendMail: false,
  mark: [],
  blockIssue: false,
};

function usePreview(type: PortalDocumentType, number: string, active = true) {
  const [preview, setPreview] = useState<DispatchPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    let alive = true;
    void previewDispatch(type, number).then((r) => {
      if (!alive) return;
      if (r.ok) setPreview(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [type, number]);
  useEffect(() => {
    if (!active) return;
    setPreview(null);
    return reload();
  }, [active, reload]);
  return { preview, error, reload };
}

function methodLabel(m: DispatchMethod, tr: Tr): string {
  return tr(`dispatch.method.${m}`);
}

function recipientsText(preview: DispatchPreview, tr: Tr): string | undefined {
  if (preview.mail.recipients.length === 0) return undefined;
  return preview.mail.recipients
    .map(
      (r) =>
        (r.cc
          ? tr("dispatch.recipientCc", { email: r.email })
          : tr("dispatch.recipientTo", { name: r.name, email: r.email })) +
        (r.allowed ? "" : tr("dispatch.notAllowlistedSuffix")),
    )
    .join(" / ");
}

/**
 * 発行ダイアログの「送付」欄。開いたとき（`opened`）に取引先の設定を読み、
 * 選んだ内容を `onChange` で返す。
 */
export function DispatchSection({
  type,
  number,
  opened,
  onChange,
}: {
  type: PortalDocumentType;
  number: string;
  opened: boolean;
  onChange: (choice: DispatchChoice) => void;
}) {
  const tr = useTranslations();
  const { preview, error } = usePreview(type, number, opened);
  const [sendMail, setSendMail] = useState(false);
  const [mark, setMark] = useState<("POST" | "FAX")[]>([]);

  useEffect(() => {
    if (!preview) return;
    setSendMail(preview.mail.checked);
    setMark([]);
  }, [preview]);

  useEffect(() => {
    onChange({
      // 「発行時に必須」はサーバーが発行と同時に送る（lib/document-dispatch.ts
      // onIssued）。ここでも送ると 2 通になる。
      sendMail:
        sendMail && preview?.mail.blocked == null && !preview?.mail.locked,
      mark,
      blockIssue: preview?.mail.blockIssue ?? false,
    });
  }, [sendMail, mark, preview, onChange]);

  if (error) {
    return (
      <Text c="red" size="xs">
        {error}
      </Text>
    );
  }
  if (!preview) return <Loader size="xs" />;
  if (preview.methods.length === 0) return null;

  return (
    <Stack gap="xs">
      <Text fw={600} size="sm">
        {tr("dispatch.title")}
      </Text>
      {preview.methods.map((m) => {
        if (m.method === "EMAIL") {
          return (
            <Checkbox
              checked={sendMail}
              description={
                preview.mail.blocked
                  ? tr(`dispatch.block.${preview.mail.blocked}`)
                  : recipientsText(preview, tr)
              }
              disabled={preview.mail.blocked != null || preview.mail.locked}
              key="EMAIL"
              label={tr(
                `dispatch.mailLabel.${preview.mail.mode ?? "OPTIONAL"}`,
              )}
              onChange={(e) => setSendMail(e.currentTarget.checked)}
            />
          );
        }
        if (m.method === "PORTAL") {
          return (
            <Text c="dimmed" key="PORTAL" size="xs">
              {m.blocked
                ? tr(`dispatch.block.${m.blocked}`)
                : preview.hasPortalAccount
                  ? tr("dispatch.portalOnIssue")
                  : tr("dispatch.portalNoAccount")}
            </Text>
          );
        }
        const manual = m.method as "POST" | "FAX";
        return (
          <Checkbox
            checked={mark.includes(manual)}
            description={tr("dispatch.markLaterNote")}
            key={manual}
            label={tr(`dispatch.markNow.${manual}`)}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              setMark((cur) =>
                on ? [...cur, manual] : cur.filter((x) => x !== manual),
              );
            }}
          />
        );
      })}
      {preview.mail.blockIssue && (
        <Alert color="red" variant="light">
          {tr("dispatch.issueBlocked")}
        </Alert>
      )}
    </Stack>
  );
}

/**
 * 発行が通ったあとに、選んだ送付を実行して結果を通知する。失敗しても発行は
 * 済んでいるので、詳細の「送付」タブから送り直せると案内する。
 */
export async function runDispatchAfterIssue(
  type: PortalDocumentType,
  number: string,
  choice: DispatchChoice,
  tr: Tr,
): Promise<void> {
  if (choice.sendMail) {
    const r = await sendDocumentEmail(type, number);
    notifyMail(r, tr);
  }
  for (const m of choice.mark) {
    const r = await markDispatched(type, number, m);
    if (!r.ok) {
      notifications.show({
        color: "orange",
        message: r.error,
        title: tr("dispatch.markFailed"),
      });
    }
  }
}

function notifyMail(
  r: Awaited<ReturnType<typeof sendDocumentEmail>>,
  tr: Tr,
): void {
  if (!r.ok) {
    notifications.show({
      color: "orange",
      message: r.error,
      title: tr("dispatch.mailFailedTitle"),
    });
    return;
  }
  const ok = r.data.results.filter((x) => x.ok).map((x) => x.email);
  const ng = r.data.results.filter((x) => !x.ok).map((x) => x.email);
  if (ok.length > 0) {
    notifications.show({
      color: "green",
      message: tr("dispatch.mailSent", { emails: ok.join(", ") }),
      title: tr("dispatch.mailSentTitle"),
    });
  }
  if (ng.length > 0) {
    notifications.show({
      color: "orange",
      message: tr("dispatch.mailPartlyFailed", { emails: ng.join(", ") }),
      title: tr("dispatch.mailFailedTitle"),
    });
  }
}

/** 詳細画面の「送付」タブ。 */
export function DocumentDispatchPanel({
  type,
  number,
}: {
  type: PortalDocumentType;
  number: string;
}) {
  const tr = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const { preview, error, reload } = usePreview(type, number);
  const [pending, start] = useTransition();
  const [refreshKey, setRefreshKey] = useState(0);

  if (error) return <Text c="red">{error}</Text>;
  if (!preview) return <Loader size="sm" />;

  const after = () => {
    reload();
    setRefreshKey((k) => k + 1);
    router.refresh();
  };
  const sendMail = () =>
    start(async () => {
      notifyMail(await sendDocumentEmail(type, number), tr);
      after();
    });
  const mark = (m: "POST" | "FAX") =>
    start(async () => {
      const r = await markDispatched(type, number, m);
      notifications.show(
        r.ok
          ? {
              color: "green",
              message: methodLabel(m, tr),
              title: tr("dispatch.marked"),
            }
          : {
              color: "red",
              message: r.error,
              title: tr("dispatch.markFailed"),
            },
      );
      after();
    });

  if (preview.methods.length === 0) {
    return (
      <Stack gap="md">
        <Text c="dimmed" size="sm">
          {tr("dispatch.noMethods")}
        </Text>
        <DispatchTimelineView
          number={number}
          refreshKey={refreshKey}
          type={type}
        />
      </Stack>
    );
  }

  return (
    <Stack gap="sm">
      {!preview.visible && (
        <Alert color="gray" variant="light">
          {tr("dispatch.block.notVisible")}
        </Alert>
      )}
      {preview.methods.map((m) => (
        <Paper key={m.method} p="sm" radius="md" withBorder>
          <Group justify="space-between" wrap="wrap">
            <Stack gap={2} miw={0}>
              <Group gap="xs">
                <Text fw={600} size="sm">
                  {methodLabel(m.method, tr)}
                </Text>
                {m.doneAt ? (
                  <Badge color="green" variant="light">
                    {tr("dispatch.doneAt", { date: fmt.dateTime(m.doneAt) })}
                  </Badge>
                ) : m.blocked ? (
                  <Badge color="gray" variant="light">
                    {tr("dispatch.notAvailable")}
                  </Badge>
                ) : (
                  <Badge color={m.required ? "orange" : "gray"} variant="light">
                    {m.required
                      ? tr("dispatch.notDoneRequired")
                      : tr("dispatch.notDone")}
                  </Badge>
                )}
              </Group>
              <Text c="dimmed" size="xs">
                {m.blocked
                  ? tr(`dispatch.block.${m.blocked}`)
                  : m.method === "EMAIL"
                    ? (recipientsText(preview, tr) ??
                      tr("dispatch.block.noRecipient"))
                    : m.method === "PORTAL"
                      ? preview.hasPortalAccount
                        ? tr("dispatch.portalOnIssue")
                        : tr("dispatch.portalNoAccount")
                      : tr("dispatch.markLaterNote")}
              </Text>
            </Stack>
            {preview.visible && m.method === "EMAIL" && !m.blocked && (
              <SecondaryButton
                disabled={preview.mail.recipients.length === 0}
                leftSection={<IconMailForward size={14} />}
                loading={pending}
                onClick={sendMail}
              >
                {m.doneAt ? tr("dispatch.resend") : tr("dispatch.sendMail")}
              </SecondaryButton>
            )}
            {preview.visible &&
              (m.method === "POST" || m.method === "FAX") &&
              !m.doneAt && (
                <SecondaryButton
                  loading={pending}
                  onClick={() => mark(m.method as "POST" | "FAX")}
                >
                  {tr("dispatch.markDone")}
                </SecondaryButton>
              )}
          </Group>
        </Paper>
      ))}
      <DispatchTimelineView
        number={number}
        refreshKey={refreshKey}
        type={type}
      />
    </Stack>
  );
}

/**
 * 必要な送付が残っているときに詳細の最上部へ出すカード（design.md §10.9）。
 * メールが強制されているのに未送付なら赤、それ以外は青。
 */
export function DispatchActionCard({
  type,
  number,
  onOpen,
}: {
  type: PortalDocumentType;
  number: string;
  /** 「送付」タブを開く。 */
  onOpen: () => void;
}) {
  const tr = useTranslations();
  const { preview } = usePreview(type, number);
  if (!preview || !preview.visible || preview.outstanding.length === 0) {
    return null;
  }
  const forcedMail =
    preview.outstanding.includes("EMAIL") && !preview.canMarkSentManually;
  return (
    <ActionCard
      actions={
        <SecondaryButton leftSection={<IconSend size={14} />} onClick={onOpen}>
          {tr("dispatch.openTab")}
        </SecondaryButton>
      }
      description={tr("dispatch.outstanding", {
        methods: preview.outstanding
          .map((m) => methodLabel(m, tr))
          .join(tr("dispatch.listSeparator")),
      })}
      icon={<IconSend size={18} />}
      title={
        forcedMail
          ? tr("dispatch.mailRequiredTitle")
          : tr("dispatch.outstandingTitle")
      }
      tone={forcedMail ? "alert" : "action"}
    />
  );
}

/**
 * 送付状況（§3）— メール 1 通ごとの記録と、社外での出来事の時系列。
 * 段（バッジ）は lib/dispatch-status-core.ts dispatchStage がサーバーで出した値。
 * 開封は常に「推定」と出す（メールソフト次第でどちらにも外れる）。
 */
export function DispatchTimelineView({
  type,
  number,
  refreshKey,
}: {
  type: PortalDocumentType;
  number: string;
  refreshKey?: number;
}) {
  const tr = useTranslations();
  const fmt = useFormat();
  const [data, setData] = useState<DispatchTimeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    void refreshKey;
    void reload;
    void listDispatchTimeline(type, number).then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [type, number, refreshKey, reload]);

  if (error) return <Text c="red">{error}</Text>;
  if (!data) return <Loader size="sm" />;

  return (
    <Stack gap="sm">
      <Group gap="xs">
        <Text fw={600} size="sm">
          {tr("dispatch.status.title")}
        </Text>
        <Badge color={DISPATCH_STAGE_COLOR[data.stage]} variant="light">
          {tr(`dispatch.stage.${data.stage}`)}
        </Badge>
      </Group>
      {data.deliveries.length > 0 && (
        <Stack gap={4}>
          {data.deliveries.map((d) => (
            <Paper key={d.id} p="xs" radius="sm" withBorder>
              <Group gap="xs" justify="space-between" wrap="wrap">
                <Group gap="xs" miw={0} wrap="wrap">
                  <Badge
                    color={d.status === "SENT" ? "blue" : "red"}
                    variant="light"
                  >
                    {d.status === "SENT"
                      ? tr("dispatch.status.sent")
                      : tr(
                          `dispatch.status.failed.${d.failureReason ?? "sendFailed"}`,
                        )}
                  </Badge>
                  <Text size="sm">
                    {d.cc
                      ? tr("dispatch.recipientCc", { email: d.recipient })
                      : d.recipient}
                  </Text>
                  {d.openCount > 0 && (
                    <Badge color="gray" variant="outline">
                      {tr("dispatch.status.openedEstimate", {
                        count: d.openCount,
                      })}
                    </Badge>
                  )}
                </Group>
                <Text c="dimmed" size="xs">
                  {fmt.dateTime(d.sentAt)}
                  {d.sentBy ? ` · ${d.sentBy}` : ""}
                  {d.linkRevokedAt
                    ? ` · ${tr("dispatch.status.linkRevoked")}`
                    : d.linkExpiresAt
                      ? ` · ${tr("dispatch.status.linkExpires", { date: fmt.dateTime(d.linkExpiresAt) })}`
                      : ""}
                </Text>
              </Group>
              <LinkControls
                canApprove={data.canApprove}
                canRequest={data.canRequest}
                delivery={d}
                onChanged={() => setReload((k) => k + 1)}
              />
            </Paper>
          ))}
        </Stack>
      )}
      {data.events.length === 0 ? (
        <Text c="dimmed" size="xs">
          {tr("dispatch.status.noEvents")}
        </Text>
      ) : (
        <Timeline bulletSize={14} lineWidth={2}>
          {data.events.map((e, i) => (
            <Timeline.Item
              key={`${e.at}-${i}`}
              title={<Text size="sm">{tr(`dispatch.event.${e.action}`)}</Text>}
            >
              <Text c="dimmed" size="xs">
                {fmt.dateTime(e.at)}
                {e.recipient ? ` · ${e.recipient}` : ""}
                {e.ip ? ` · ${e.ip}` : ""}
              </Text>
              {e.userAgent && (
                <Text c="dimmed" lineClamp={1} size="xs">
                  {e.userAgent}
                </Text>
              )}
            </Timeline.Item>
          ))}
        </Timeline>
      )}
    </Stack>
  );
}

type DeliveryRow = DispatchTimeline["deliveries"][number];

/**
 * 1 通ぶんのリンクの操作（§4）— 期限の延長・短縮・削除の申請と、進行中の
 * 申請の承認・差し戻し・取り下げ。出し分けは画面だけで、判定はサーバー。
 */
function LinkControls({
  delivery: d,
  canRequest,
  canApprove,
  onChanged,
}: {
  delivery: DeliveryRow;
  canRequest: boolean;
  canApprove: boolean;
  onChanged: () => void;
}) {
  const tr = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (d.status !== "SENT" || !d.linkId || d.linkRevokedAt) return null;
  const done = () => {
    onChanged();
    router.refresh();
  };
  const change = d.pendingChange;
  if (change) {
    return (
      <Alert
        color={change.kind === "DELETE" ? "red" : "yellow"}
        mt="xs"
        variant="light"
      >
        <Stack gap={4}>
          <Text size="sm">
            {change.newExpiresAt
              ? tr(`portalLinkChange.pending.${change.kind}`, {
                  date: fmt.dateTime(change.newExpiresAt),
                })
              : tr("portalLinkChange.pending.DELETE")}
          </Text>
          <Text c="dimmed" size="xs">
            {tr("portalLinkChange.pendingMeta", {
              by: change.requestedBy ?? "—",
              at: fmt.dateTime(change.requestedAt),
              reason: change.reason,
            })}
          </Text>
          <Group gap="xs" mt={4}>
            {canApprove && (
              <>
                <SecondaryButton
                  color="green"
                  loading={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await approvePortalLinkChange(change.id);
                      notifications.show(
                        r.ok
                          ? {
                              color: "green",
                              title: tr("common.completed"),
                              message: r.data.completed
                                ? tr(`portalLinkChange.applied.${change.kind}`)
                                : tr("portalLinkChange.approvedStep"),
                            }
                          : {
                              color: "red",
                              title: tr("common.error2"),
                              message: r.error,
                            },
                      );
                      done();
                    })
                  }
                  size="compact-sm"
                >
                  {tr("common.approve")}
                </SecondaryButton>
                <SecondaryButton
                  color="red"
                  onClick={() =>
                    openRejectLinkChangeModal({
                      tr,
                      changeId: change.id,
                      onDone: done,
                    })
                  }
                  size="compact-sm"
                >
                  {tr("common.sendBack")}
                </SecondaryButton>
              </>
            )}
            {canRequest && (
              <SecondaryButton
                loading={pending}
                onClick={() =>
                  start(async () => {
                    const r = await cancelPortalLinkChange(change.id);
                    if (!r.ok) {
                      notifications.show({
                        color: "red",
                        title: tr("common.error2"),
                        message: r.error,
                      });
                    }
                    done();
                  })
                }
                size="compact-sm"
              >
                {tr("portalLinkChange.withdraw")}
              </SecondaryButton>
            )}
          </Group>
        </Stack>
      </Alert>
    );
  }
  if (!canRequest || !d.linkExpiresAt) return null;
  const expired = new Date(d.linkExpiresAt) <= new Date();
  const open = (kind: "EXTEND" | "SHORTEN" | "DELETE") =>
    openLinkChangeModal({
      tr,
      linkId: d.linkId as string,
      kind,
      currentExpiresAt: d.linkExpiresAt as string,
      onDone: done,
    });
  return (
    <Group gap="xs" mt="xs">
      {!expired && (
        <>
          <SecondaryButton onClick={() => open("EXTEND")} size="compact-sm">
            {tr("portalLinkChange.submit.EXTEND")}
          </SecondaryButton>
          <SecondaryButton onClick={() => open("SHORTEN")} size="compact-sm">
            {tr("portalLinkChange.submit.SHORTEN")}
          </SecondaryButton>
        </>
      )}
      <SecondaryButton
        color="red"
        onClick={() => open("DELETE")}
        size="compact-sm"
      >
        {tr("portalLinkChange.submit.DELETE")}
      </SecondaryButton>
    </Group>
  );
}
