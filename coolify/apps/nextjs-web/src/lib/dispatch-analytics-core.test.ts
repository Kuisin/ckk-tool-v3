import { describe, expect, it } from "vitest";
import {
  type AnalyticsDelivery,
  type AnalyticsDoc,
  type AnalyticsEvent,
  analyzeDispatch,
} from "./dispatch-analytics-core";

const now = new Date("2026-12-04T00:00:00Z");
const doc = (n: string, over: Partial<AnalyticsDoc> = {}): AnalyticsDoc => ({
  type: "invoices",
  docRef: `CKK/${n}`,
  number: n,
  partnerName: "A",
  dueDate: null,
  ...over,
});
const sent = (
  n: string,
  over: Partial<AnalyticsDelivery> = {},
): AnalyticsDelivery => ({
  type: "invoices",
  docRef: `CKK/${n}`,
  status: "SENT",
  sentAt: "2026-12-01T00:00:00Z",
  linkDead: false,
  recipient: "a***@x.jp",
  linkId: `L-${n}`,
  ...over,
});
const ev = (n: string, action: string, at: string): AnalyticsEvent => ({
  type: "invoices",
  docRef: `CKK/${n}`,
  action,
  at,
  linkId: `L-${n}`,
});

describe("analyzeDispatch", () => {
  it("率は書類単位・送れた書類が分母", () => {
    const r = analyzeDispatch(
      [doc("INV-1"), doc("INV-2"), doc("INV-3")],
      [sent("INV-1"), sent("INV-2"), sent("INV-3", { status: "FAILED" })],
      [
        ev("INV-1", "LINK_OPEN", "2026-12-01T01:00:00Z"),
        ev("INV-1", "VIEW", "2026-12-01T02:00:00Z"),
        ev("INV-2", "MAIL_OPEN", "2026-12-01T03:00:00Z"),
      ],
      now,
    );
    expect(r.documents).toBe(3);
    expect(r.mailsSent).toBe(2);
    expect(r.mailsFailed).toBe(1);
    expect(r.rates.opened).toBe(1);
    expect(r.rates.viewed).toBe(0.5);
    expect(r.medianHoursToView).toBe(2);
  });

  it("期日が近いのに未閲覧の請求書・読まれないまま期限切れ", () => {
    const r = analyzeDispatch(
      [
        doc("INV-1", { dueDate: "2026-12-06" }),
        doc("INV-2", { dueDate: "2027-03-01" }),
        doc("INV-3"),
      ],
      [sent("INV-1"), sent("INV-2"), sent("INV-3", { linkDead: true })],
      [],
      now,
    );
    expect(r.dueSoonUnviewed.map((o) => o.number)).toEqual(["INV-1"]);
    expect(r.expiredUnread.map((o) => o.number)).toEqual(["INV-3"]);
  });

  it("確認コードの失敗が続く宛先", () => {
    const r = analyzeDispatch(
      [doc("INV-1")],
      [sent("INV-1")],
      [
        ev("INV-1", "OTP_FAILED", "2026-12-01T01:00:00Z"),
        ev("INV-1", "OTP_FAILED", "2026-12-01T01:01:00Z"),
        ev("INV-1", "OTP_LOCKED", "2026-12-01T01:02:00Z"),
      ],
      now,
    );
    expect(r.otpTrouble).toEqual([
      { recipient: "a***@x.jp", failures: 3, number: "INV-1" },
    ]);
  });

  it("何も無ければゼロ", () => {
    const r = analyzeDispatch([], [], [], now);
    expect(r.rates.viewed).toBe(0);
    expect(r.medianHoursToView).toBeNull();
  });
});
