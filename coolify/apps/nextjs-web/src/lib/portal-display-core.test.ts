import { describe, expect, it } from "vitest";
import {
  type DisplayRow,
  joinCustomerRefs,
  portalNumberDisplay,
  portalStatusOf,
  resolvePortalDisplay,
} from "./portal-display-core";
import { VISIBLE_STATUS_FOR_TEST } from "./portal-documents-core";

const row = (
  resourceType: string | null,
  bpId: string | null,
  showStatus: boolean | null,
  numberDisplay: string | null,
): DisplayRow => ({ resourceType, bpId, showStatus, numberDisplay });

describe("resolvePortalDisplay", () => {
  it("行が無ければ組み込み（状態は出さない・社内の番号）= 従来の見え方", () => {
    const d = resolvePortalDisplay([], "invoices", ["bp1"]);
    expect(d.showStatus).toEqual({ value: false, source: "builtin" });
    expect(d.numberDisplay).toEqual({ value: "INTERNAL", source: "builtin" });
  });

  it("具体的な段が勝つ: 取引先 > 書類種別 > 全体", () => {
    const rows = [
      row(null, null, false, "INTERNAL"),
      row("invoices", null, true, "BOTH"),
      row("invoices", "bp1", false, "CUSTOMER_REF"),
    ];
    expect(resolvePortalDisplay(rows, "invoices", ["bp1"])).toEqual({
      showStatus: { value: false, source: "partner", bpId: "bp1" },
      numberDisplay: { value: "CUSTOMER_REF", source: "partner", bpId: "bp1" },
    });
    expect(resolvePortalDisplay(rows, "invoices", ["bp2"]).showStatus).toEqual({
      value: true,
      source: "documentType",
    });
    expect(resolvePortalDisplay(rows, "quotes", ["bp1"]).numberDisplay).toEqual(
      { value: "INTERNAL", source: "global" },
    );
  });

  it("欄ごとに独立して上の段へ落ちる", () => {
    const rows = [
      row(null, null, false, "INTERNAL"),
      row("delivery_notes", null, true, null),
      row("delivery_notes", "bp1", null, "CUSTOMER_REF"),
    ];
    const d = resolvePortalDisplay(rows, "delivery_notes", ["bp1"]);
    expect(d.showStatus).toEqual({ value: true, source: "documentType" });
    expect(d.numberDisplay).toEqual({
      value: "CUSTOMER_REF",
      source: "partner",
      bpId: "bp1",
    });
  });

  it("支店に行が無ければ親の取引先の行を使う", () => {
    const rows = [row("invoices", "parent", true, null)];
    const d = resolvePortalDisplay(rows, "invoices", ["branch", "parent"]);
    expect(d.showStatus).toEqual({
      value: true,
      source: "partner",
      bpId: "parent",
    });
  });

  it("知らない番号の出し方は無いものとして飛ばす", () => {
    const rows = [
      row(null, null, false, "INTERNAL"),
      row("invoices", null, null, "SOMETHING"),
    ];
    expect(resolvePortalDisplay(rows, "invoices", []).numberDisplay).toEqual({
      value: "INTERNAL",
      source: "global",
    });
  });
});

describe("portalStatusOf", () => {
  it("ポータルに出る状態はすべて社外向けの状態に畳める", () => {
    for (const [type, statuses] of Object.entries(VISIBLE_STATUS_FOR_TEST)) {
      for (const s of statuses) {
        expect(
          portalStatusOf(type as keyof typeof VISIBLE_STATUS_FOR_TEST, s),
          `${type}:${s}`,
        ).not.toBeNull();
      }
    }
  });

  it("社内の途中経過は出さない", () => {
    expect(portalStatusOf("quotes", "DRAFT")).toBeNull();
    expect(portalStatusOf("order_acceptances", "IMPORT")).toBeNull();
    expect(portalStatusOf("order_acceptances", "PRICE_DIFF")).toBeNull();
    expect(portalStatusOf("invoices", "DRAFT")).toBeNull();
  });

  it("注文請書の承認済・展開済・アーカイブは取引先には同じ「確定」", () => {
    for (const s of ["APPROVED", "COMPLETED", "ARCHIVED"]) {
      expect(portalStatusOf("order_acceptances", s)).toBe("confirmed");
    }
  });
});

describe("portalNumberDisplay", () => {
  it("INTERNAL は社内の番号だけ", () => {
    expect(portalNumberDisplay("INTERNAL", "INV-2026-00001", "PO-1")).toEqual({
      displayNumber: "INV-2026-00001",
      subNumber: null,
    });
  });
  it("CUSTOMER_REF は取引先の番号。無ければ社内の番号に落ちる", () => {
    expect(
      portalNumberDisplay("CUSTOMER_REF", "INV-2026-00001", "PO-1"),
    ).toEqual({ displayNumber: "PO-1", subNumber: null });
    expect(portalNumberDisplay("CUSTOMER_REF", "QOT-2026-00001", null)).toEqual(
      { displayNumber: "QOT-2026-00001", subNumber: null },
    );
  });
  it("BOTH は社内の番号に取引先の番号を添える", () => {
    expect(portalNumberDisplay("BOTH", "INV-2026-00001", "PO-1")).toEqual({
      displayNumber: "INV-2026-00001",
      subNumber: "PO-1",
    });
  });
});

describe("joinCustomerRefs", () => {
  it("空白と重複を落とし、出てきた順に並べる", () => {
    expect(joinCustomerRefs(["PO-2", " PO-1 ", null, "PO-2", ""])).toBe(
      "PO-2, PO-1",
    );
    expect(joinCustomerRefs([null, "  "])).toBeNull();
  });
});
