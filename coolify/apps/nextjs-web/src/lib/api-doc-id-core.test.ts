import { describe, expect, it } from "vitest";
import {
  apiDocId,
  apiDocNumber,
  apiIdFromAudit,
  parseApiDocId,
} from "./api-doc-id-core";

const UUID = "3f2b8a1c-1d2e-4f50-9a6b-7c8d9e0f1a2b";

describe("apiDocId — 保存形の参照 → 外部 API の id", () => {
  it("法人コード + 番号を `~` でつなぐ（URL の 1 区切りにそのまま入る）", () => {
    expect(apiDocId("CKK/QOT-2026-00001")).toBe("CKK~QOT-2026-00001");
    expect(apiDocId("CKK/ORD-2026-00042-01")).toBe("CKK~ORD-2026-00042-01");
    expect(encodeURIComponent(apiDocId("CKK/QOT-2026-00001") as string)).toBe(
      "CKK~QOT-2026-00001",
    );
  });

  it("同じ番号でも法人が違えば別の id", () => {
    expect(apiDocId("CKK/INV-2026-00001")).not.toBe(
      apiDocId("SUB/INV-2026-00001"),
    );
  });

  it("参照でないもの（null・番号だけ・uuid）は null", () => {
    expect(apiDocId(null)).toBeNull();
    expect(apiDocId(undefined)).toBeNull();
    expect(apiDocId("")).toBeNull();
    expect(apiDocId("QOT-2026-00001")).toBeNull();
    expect(apiDocId(UUID)).toBeNull();
  });
});

describe("parseApiDocId — 外部 API の id → 部品", () => {
  it("id の姿だけを受け、保存形に戻せる", () => {
    expect(parseApiDocId("CKK~QOT-2026-00001")).toEqual({
      companyCode: "CKK",
      number: "QOT-2026-00001",
      ref: "CKK/QOT-2026-00001",
    });
    expect(parseApiDocId("CKK%7EORD-2026-00042-01")?.ref).toBe(
      "CKK/ORD-2026-00042-01",
    );
  });

  it("番号だけ・保存形・uuid・壊れた値は受けない", () => {
    expect(parseApiDocId("QOT-2026-00001")).toBeNull();
    expect(parseApiDocId("CKK/QOT-2026-00001")).toBeNull();
    expect(parseApiDocId(UUID)).toBeNull();
    expect(parseApiDocId("~QOT-2026-00001")).toBeNull();
    expect(parseApiDocId("CKK~")).toBeNull();
    expect(parseApiDocId("CKK~hello")).toBeNull();
    expect(parseApiDocId("%E0%A4%A")).toBeNull();
  });

  it("apiDocId と往復する", () => {
    const id = apiDocId("SUB/DOR-2027-00003") as string;
    expect(apiDocId(parseApiDocId(id)?.ref)).toBe(id);
    expect(apiDocNumber(id)).toBe("DOR-2027-00003");
    expect(apiDocNumber(12)).toBeNull();
    expect(apiDocNumber(null)).toBeNull();
  });
});

describe("apiIdFromAudit — 監査行 → 一覧と同じ id（Webhook / /deletions）", () => {
  const row = (o: Partial<Parameters<typeof apiIdFromAudit>[0]>) => ({
    tableName: "delivery_orders",
    recordId: null,
    recordKey: null,
    ...o,
  });

  it("書類は record_key（参照）から", () => {
    expect(
      apiIdFromAudit(
        row({ recordId: "DOR-2026-00003", recordKey: "CKK/DOR-2026-00003" }),
      ),
    ).toBe("CKK~DOR-2026-00003");
    expect(
      apiIdFromAudit(
        row({
          tableName: "order_lines",
          recordId: "ORD-2026-00042-01",
          recordKey: "CKK/ORD-2026-00042-01",
        }),
      ),
    ).toBe("CKK~ORD-2026-00042-01");
  });

  it("record_key が無い古い行は record_id / 本文の docRef から", () => {
    expect(apiIdFromAudit(row({ recordId: "CKK~DOR-2026-00003" }))).toBe(
      "CKK~DOR-2026-00003",
    );
    expect(
      apiIdFromAudit(
        row({
          recordId: "DOR-2026-00003",
          beforeData: { id: UUID, docRef: "CKK/DOR-2026-00003" },
        }),
      ),
    ).toBe("CKK~DOR-2026-00003");
  });

  it("法人が分からない（番号だけ・uuid だけ）行は null — 既定の法人を当てない", () => {
    expect(
      apiIdFromAudit(
        row({ recordId: "DOR-2026-00003", beforeData: { id: UUID } }),
      ),
    ).toBeNull();
    expect(apiIdFromAudit(row({}))).toBeNull();
  });

  it("指示書（record_key が uuid）は本文の docRef だけ。無ければ null", () => {
    expect(
      apiIdFromAudit(
        row({ tableName: "work_orders", recordId: "4711", recordKey: UUID }),
      ),
    ).toBeNull();
    expect(
      apiIdFromAudit(
        row({
          tableName: "work_orders",
          recordId: "4711",
          recordKey: UUID,
          afterData: { docRef: "CKK/WOR-2026-00012" },
        }),
      ),
    ).toBe("CKK~WOR-2026-00012");
  });

  it("マスタ・締日処理は record_key が主キー（数字だけなら数値）", () => {
    expect(apiIdFromAudit(row({ tableName: "plants", recordKey: "12" }))).toBe(
      12,
    );
    expect(
      apiIdFromAudit(row({ tableName: "business_partners", recordKey: UUID })),
    ).toBe(UUID);
    expect(
      apiIdFromAudit(row({ tableName: "billing_closings", recordKey: UUID })),
    ).toBe(UUID);
    expect(apiIdFromAudit(row({ tableName: "plants" }))).toBeNull();
  });
});
