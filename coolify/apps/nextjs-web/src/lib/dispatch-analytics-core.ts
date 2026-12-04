/**
 * dispatch-analytics-core.ts — 書類の送付の分析（純ロジック・client-safe）。
 * _specs/feature/06-document-dispatch.md §5。XP11「送付分析」が読む。
 *
 * 単位は**書類**（同じ書類に 3 人へ送っても 1 件）。段は書類ごとに
 * dispatch-status-core.ts dispatchStage で決める（画面のバッジと同じ順序）。
 * 率の分母は「メールを 1 通でも送れた書類」。
 */

import {
  type DispatchStage,
  dispatchStage,
  stageOfAction,
} from "./dispatch-status-core";

export interface AnalyticsDoc {
  type: string;
  docRef: string;
  number: string;
  partnerName: string | null;
  /** 請求書の支払期日（ISO 日付）。 */
  dueDate: string | null;
}

export interface AnalyticsDelivery {
  type: string;
  docRef: string;
  status: string;
  sentAt: string;
  /** リンクが失効・期限切れ（または無い）か。 */
  linkDead: boolean;
  recipient: string;
  linkId: string | null;
}

export interface AnalyticsEvent {
  type: string;
  docRef: string;
  action: string;
  at: string;
  linkId: string | null;
}

export interface DocOutcome {
  type: string;
  number: string;
  docRef: string;
  partnerName: string | null;
  stage: DispatchStage;
  firstSentAt: string | null;
  dueDate: string | null;
}

export interface DispatchAnalytics {
  documents: number;
  mailsSent: number;
  mailsFailed: number;
  /** 0..1。分母はメールを送れた書類。 */
  rates: {
    opened: number;
    linkOpened: number;
    verified: number;
    viewed: number;
    pdf: number;
  };
  /** 送ってから最初に閲覧されるまでの時間の中央値（時間）。閲覧が無ければ null。 */
  medianHoursToView: number | null;
  byType: { type: string; documents: number; viewed: number }[];
  expiredUnread: DocOutcome[];
  /** 支払期日が近い（または過ぎた）のに閲覧されていない請求書。 */
  dueSoonUnviewed: DocOutcome[];
  /** 確認コードの失敗が続く宛先（セキュリティ確認用）。 */
  otpTrouble: { recipient: string; failures: number; number: string }[];
}

const ORDER: DispatchStage[] = [
  "SENT",
  "OPENED",
  "LINK_OPENED",
  "VERIFIED",
  "VIEWED",
  "PDF",
];
const atLeast = (s: DispatchStage, min: DispatchStage) =>
  ORDER.indexOf(s) >= ORDER.indexOf(min);

/** 期日がこの日数以内（過ぎたものを含む）なら「近い」。 */
export const DUE_SOON_DAYS = 7;
/** 確認コードの失敗がこの回数以上なら一覧に出す。 */
export const OTP_TROUBLE_MIN = 3;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2
    ? (v[mid] as number)
    : ((v[mid - 1] as number) + (v[mid] as number)) / 2;
}

export function analyzeDispatch(
  docs: readonly AnalyticsDoc[],
  deliveries: readonly AnalyticsDelivery[],
  events: readonly AnalyticsEvent[],
  now: Date,
): DispatchAnalytics {
  const key = (t: string, r: string) => `${t}|${r}`;
  const dByDoc = new Map<string, AnalyticsDelivery[]>();
  for (const d of deliveries) {
    const k = key(d.type, d.docRef);
    dByDoc.set(k, [...(dByDoc.get(k) ?? []), d]);
  }
  const eByDoc = new Map<string, AnalyticsEvent[]>();
  for (const e of events) {
    const k = key(e.type, e.docRef);
    eByDoc.set(k, [...(eByDoc.get(k) ?? []), e]);
  }

  const outcomes: DocOutcome[] = [];
  const hoursToView: number[] = [];
  for (const doc of docs) {
    const k = key(doc.type, doc.docRef);
    const ds = dByDoc.get(k) ?? [];
    const es = eByDoc.get(k) ?? [];
    const sent = ds.filter((d) => d.status === "SENT");
    const stage = dispatchStage({
      deliveries: ds,
      actions: es.map((e) => e.action),
      allLinksDead: sent.length > 0 && sent.every((d) => d.linkDead),
    });
    const firstSent = sent.map((d) => d.sentAt).sort()[0] ?? null;
    if (firstSent) {
      const firstView = es
        .filter((e) => {
          const s = stageOfAction(e.action);
          return s != null && atLeast(s, "VIEWED");
        })
        .map((e) => e.at)
        .sort()[0];
      if (firstView) {
        hoursToView.push(
          (Date.parse(firstView) - Date.parse(firstSent)) / 3_600_000,
        );
      }
    }
    outcomes.push({
      type: doc.type,
      number: doc.number,
      docRef: doc.docRef,
      partnerName: doc.partnerName,
      stage,
      firstSentAt: firstSent,
      dueDate: doc.dueDate,
    });
  }

  const mailed = outcomes.filter((o) => o.firstSentAt);
  const rate = (pred: (o: DocOutcome) => boolean) =>
    mailed.length ? mailed.filter(pred).length / mailed.length : 0;
  const reached = (min: DispatchStage) => (o: DocOutcome) =>
    o.stage !== "EXPIRED" && o.stage !== "FAILED" && o.stage !== "NOT_SENT"
      ? atLeast(o.stage, min)
      : false;

  const types = [...new Set(outcomes.map((o) => o.type))];
  const soon = now.getTime() + DUE_SOON_DAYS * 86_400_000;

  // 確認コードの失敗をリンク（= 宛先）ごとに数える。
  const recipientOfLink = new Map(
    deliveries.filter((d) => d.linkId).map((d) => [d.linkId as string, d]),
  );
  const failures = new Map<string, number>();
  for (const e of events) {
    if ((e.action === "OTP_FAILED" || e.action === "OTP_LOCKED") && e.linkId) {
      failures.set(e.linkId, (failures.get(e.linkId) ?? 0) + 1);
    }
  }
  const numberOf = new Map(docs.map((d) => [key(d.type, d.docRef), d.number]));

  return {
    documents: outcomes.length,
    mailsSent: deliveries.filter((d) => d.status === "SENT").length,
    mailsFailed: deliveries.filter((d) => d.status === "FAILED").length,
    rates: {
      opened: rate(reached("OPENED")),
      linkOpened: rate(reached("LINK_OPENED")),
      verified: rate(reached("VERIFIED")),
      viewed: rate(reached("VIEWED")),
      pdf: rate(reached("PDF")),
    },
    medianHoursToView: median(hoursToView),
    byType: types.map((t) => ({
      type: t,
      documents: outcomes.filter((o) => o.type === t).length,
      viewed: outcomes.filter((o) => o.type === t && reached("VIEWED")(o))
        .length,
    })),
    expiredUnread: outcomes.filter((o) => o.stage === "EXPIRED"),
    dueSoonUnviewed: outcomes.filter(
      (o) =>
        o.type === "invoices" &&
        o.dueDate != null &&
        Date.parse(o.dueDate) <= soon &&
        o.firstSentAt != null &&
        !reached("VIEWED")(o),
    ),
    otpTrouble: [...failures.entries()]
      .filter(([, n]) => n >= OTP_TROUBLE_MIN)
      .map(([linkId, n]) => {
        const d = recipientOfLink.get(linkId);
        return {
          recipient: d?.recipient ?? "—",
          failures: n,
          number: d ? (numberOf.get(key(d.type, d.docRef)) ?? "—") : "—",
        };
      })
      .sort((a, b) => b.failures - a.failures),
  };
}
