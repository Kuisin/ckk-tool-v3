import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  endOfJstDay,
  isRequestedDaysAllowed,
  type LinkTermRow,
  linkExpiryFromTerm,
  resolveLinkTermDays,
} from "./portal-link-term-core";

const rows: LinkTermRow[] = [
  { resourceType: null, bpId: null, days: 30 },
  { resourceType: "invoices", bpId: null, days: 90 },
  { resourceType: "invoices", bpId: "parent", days: 120 },
  { resourceType: "invoices", bpId: "branch", days: 60 },
  { resourceType: "quotes", bpId: "parent", days: 14 },
];

describe("resolveLinkTermDays", () => {
  it("支店 × 書類種別が最優先", () => {
    expect(resolveLinkTermDays(rows, "invoices", ["branch", "parent"])).toEqual(
      { days: 60, source: "partner", bpId: "branch" },
    );
  });

  it("支店に無ければ親の取引先", () => {
    expect(
      resolveLinkTermDays(rows, "invoices", ["other-branch", "parent"]),
    ).toEqual({ days: 120, source: "partner", bpId: "parent" });
  });

  it("取引先の行が無ければ書類種別", () => {
    expect(resolveLinkTermDays(rows, "invoices", ["x"])).toEqual({
      days: 90,
      source: "documentType",
    });
  });

  it("書類種別も無ければ全体", () => {
    expect(resolveLinkTermDays(rows, "delivery_notes", [null])).toEqual({
      days: 30,
      source: "global",
    });
  });

  it("他の書類種別の取引先の行は効かない", () => {
    expect(resolveLinkTermDays(rows, "delivery_notes", ["parent"]).source).toBe(
      "global",
    );
  });

  it("行が 1 つも無ければ組み込みの 30 日", () => {
    expect(resolveLinkTermDays([], "quotes", [])).toEqual({
      days: 30,
      source: "builtin",
    });
  });

  it("範囲外の行は飛ばす", () => {
    expect(
      resolveLinkTermDays(
        [
          { resourceType: "quotes", bpId: null, days: 999 },
          { resourceType: null, bpId: null, days: 7 },
        ],
        "quotes",
        [],
      ),
    ).toEqual({ days: 7, source: "global" });
  });
});

describe("linkExpiryFromTerm", () => {
  const now = new Date("2026-12-04T00:00:00Z");

  it("日数の 1 分手前", () => {
    expect(linkExpiryFromTerm(now, 30).getTime()).toBe(
      now.getTime() + 30 * DAY_MS - 60_000,
    );
  });

  it("書類固有の上限が早ければそちら", () => {
    const cap = new Date("2026-12-10T14:59:59Z");
    expect(linkExpiryFromTerm(now, 30, { cap })).toEqual(cap);
  });

  it("上限が遅ければ日数", () => {
    const cap = new Date("2027-12-10T00:00:00Z");
    expect(linkExpiryFromTerm(now, 7, { cap }).getTime()).toBe(
      now.getTime() + 7 * DAY_MS - 60_000,
    );
  });

  it("支払期日が遅ければそこまで延ばす", () => {
    const floor = new Date("2027-02-28T14:59:59Z");
    expect(linkExpiryFromTerm(now, 30, { floor })).toEqual(floor);
  });

  it("支払期日で延ばしても 180 日は超えない", () => {
    const floor = new Date("2028-01-01T00:00:00Z");
    expect(linkExpiryFromTerm(now, 30, { floor }).getTime()).toBe(
      now.getTime() + 180 * DAY_MS - 60_000,
    );
  });

  it("cap は floor より優先", () => {
    const cap = new Date("2026-12-10T14:59:59Z");
    const floor = new Date("2027-02-28T14:59:59Z");
    expect(linkExpiryFromTerm(now, 30, { cap, floor })).toEqual(cap);
  });

  it("endOfJstDay は JST の 23:59:59", () => {
    expect(endOfJstDay(new Date("2026-12-31T00:00:00Z")).toISOString()).toBe(
      "2026-12-31T14:59:59.000Z",
    );
  });

  it("180 日を超えない", () => {
    expect(linkExpiryFromTerm(now, 500).getTime()).toBe(
      now.getTime() + 180 * DAY_MS - 60_000,
    );
  });
});

describe("isRequestedDaysAllowed", () => {
  it("既定以下なら可", () => {
    expect(isRequestedDaysAllowed(10, 30, false)).toBe(true);
    expect(isRequestedDaysAllowed(30, 30, false)).toBe(true);
  });
  it("既定より長いのは不可（延長は承認）", () => {
    expect(isRequestedDaysAllowed(31, 30, false)).toBe(false);
  });
  it("XP11 の発行は上限まで自由", () => {
    expect(isRequestedDaysAllowed(180, 30, true)).toBe(true);
    expect(isRequestedDaysAllowed(181, 30, true)).toBe(false);
  });
  it("0 日・小数は不可", () => {
    expect(isRequestedDaysAllowed(0, 30, true)).toBe(false);
    expect(isRequestedDaysAllowed(1.5, 30, true)).toBe(false);
  });
});
