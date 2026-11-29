import { describe, expect, it } from "vitest";
import { docFields, relatedDocId, relatedLineId } from "./doc-fields";

describe("docFields — /api/v1 の書類が共通で持つ番号まわりの項目", () => {
  it("id は法人コード付きの番号。number / companyCode はその 2 つの部品", () => {
    expect(
      docFields({
        docRef: "CKK/QOT-2026-00001",
        fiscalYear: 2026,
        legacyNumber: "QOT-202607-00001",
      }),
    ).toEqual({
      id: "CKK~QOT-2026-00001",
      number: "QOT-2026-00001",
      companyCode: "CKK",
      fiscalYear: 2026,
      legacyNumber: "QOT-202607-00001",
    });
  });

  it("同じ番号でも法人が違えば id が違う", () => {
    const a = docFields({
      docRef: "CKK/INV-2026-00001",
      fiscalYear: 2026,
      legacyNumber: null,
    });
    const b = docFields({
      docRef: "SUB/INV-2026-00001",
      fiscalYear: 2026,
      legacyNumber: null,
    });
    expect(a.number).toBe(b.number);
    expect(a.id).not.toBe(b.id);
    expect(a.legacyNumber).toBeNull();
  });

  it("number に法人コードを混ぜない（人に見せる姿のまま）", () => {
    const d = docFields({
      docRef: "CKK/WOR-2026-00012",
      fiscalYear: 2026,
      legacyNumber: null,
    });
    expect(d.number).not.toContain("CKK");
  });
});

describe("relatedDocId / relatedLineId — 関係の先の id", () => {
  it("関係があれば一覧と同じ id を返す", () => {
    expect(relatedDocId({ docRef: "CKK/DOR-2026-00003" })).toBe(
      "CKK~DOR-2026-00003",
    );
    expect(relatedLineId({ lineRef: "CKK/ORD-2026-00042-01" })).toBe(
      "CKK~ORD-2026-00042-01",
    );
  });

  it("関係が無い・枝番の付く前は null", () => {
    expect(relatedDocId(null)).toBeNull();
    expect(relatedDocId(undefined)).toBeNull();
    expect(relatedLineId({ lineRef: null })).toBeNull();
    expect(relatedLineId(null)).toBeNull();
  });
});
