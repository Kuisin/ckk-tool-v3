/**
 * login-history-filter-core.test.ts — SY0D の URL クエリ許可リスト。
 *
 * 守るもの: 不正なクエリ値が Prisma の enum 条件へ届かないこと。届くと
 * PrismaClientValidationError で画面ごと 500 になる（実際に起きた壊れ方）。
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOGIN_HISTORY_DAYS,
  loginHistoryHrefForUser,
  parseDeviceOwnership,
  parseLoginHistoryDays,
  parseLoginOutcome,
  parseLoginSurface,
  parseLoginUserId,
} from "./login-history-filter-core";

describe("parseLoginOutcome", () => {
  it("許可した値はそのまま返す", () => {
    expect(parseLoginOutcome("SUCCESS")).toBe("SUCCESS");
    expect(parseLoginOutcome("FAILURE")).toBe("FAILURE");
  });
  it("外れた値・空・null は null（絞り込みなし）", () => {
    expect(parseLoginOutcome("success")).toBeNull();
    expect(parseLoginOutcome("'; DROP TABLE")).toBeNull();
    expect(parseLoginOutcome("")).toBeNull();
    expect(parseLoginOutcome(null)).toBeNull();
    expect(parseLoginOutcome(undefined)).toBeNull();
  });
});

describe("parseLoginSurface", () => {
  it("WEB / KIOSK / PORTAL の 3 択", () => {
    expect(parseLoginSurface("WEB")).toBe("WEB");
    expect(parseLoginSurface("KIOSK")).toBe("KIOSK");
    expect(parseLoginSurface("PORTAL")).toBe("PORTAL");
  });
  it("面に無い値は null", () => {
    expect(parseLoginSurface("MOBILE")).toBeNull();
    expect(parseLoginSurface("web")).toBeNull();
  });
});

describe("parseDeviceOwnership", () => {
  it("DEVICE_OWNERSHIP の 4 値", () => {
    for (const v of [
      "COMPANY_MANAGED",
      "COMPANY_NETWORK",
      "UNMANAGED",
      "UNKNOWN",
    ]) {
      expect(parseDeviceOwnership(v)).toBe(v);
    }
  });
  it("外れた値は null（以前は as never でそのまま Prisma に渡していた）", () => {
    expect(parseDeviceOwnership("PERSONAL")).toBeNull();
    expect(parseDeviceOwnership("")).toBeNull();
    expect(parseDeviceOwnership(null)).toBeNull();
  });
});

describe("parseLoginHistoryDays", () => {
  it("1〜400 の数はそのまま", () => {
    expect(parseLoginHistoryDays("1")).toBe(1);
    expect(parseLoginHistoryDays("30")).toBe(30);
    expect(parseLoginHistoryDays("400")).toBe(400);
  });
  it("範囲外・非数・未指定は既定 7 日", () => {
    expect(parseLoginHistoryDays(null)).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
    expect(parseLoginHistoryDays("0")).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
    expect(parseLoginHistoryDays("-3")).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
    expect(parseLoginHistoryDays("401")).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
    expect(parseLoginHistoryDays("abc")).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
    expect(parseLoginHistoryDays("Infinity")).toBe(DEFAULT_LOGIN_HISTORY_DAYS);
  });
});

describe("parseLoginUserId", () => {
  it("uuid はそのまま（小文字に揃える）", () => {
    expect(parseLoginUserId("9a1c2e34-56f7-4890-abcd-ef0123456789")).toBe(
      "9a1c2e34-56f7-4890-abcd-ef0123456789",
    );
    expect(parseLoginUserId("9A1C2E34-56F7-4890-ABCD-EF0123456789")).toBe(
      "9a1c2e34-56f7-4890-abcd-ef0123456789",
    );
  });
  it("uuid でない値は null（uuid 列へ届かせない）", () => {
    expect(parseLoginUserId("admin")).toBeNull();
    expect(parseLoginUserId("42")).toBeNull();
    expect(parseLoginUserId("")).toBeNull();
    expect(parseLoginUserId(null)).toBeNull();
    expect(parseLoginUserId(undefined)).toBeNull();
  });
});

describe("loginHistoryHrefForUser", () => {
  const id = "9a1c2e34-56f7-4890-abcd-ef0123456789";
  it("user を付けた SY0D の URL", () => {
    expect(loginHistoryHrefForUser(id)).toBe(
      `/settings/login-history?user=${id}`,
    );
  });
  it("days を渡すと期間も付く", () => {
    expect(loginHistoryHrefForUser(id, 30)).toBe(
      `/settings/login-history?user=${id}&days=30`,
    );
  });
});
