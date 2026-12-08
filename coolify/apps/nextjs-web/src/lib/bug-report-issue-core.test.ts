import { describe, expect, it } from "vitest";
import {
  type BugReportIssueInput,
  buildBugReportIssue,
  fenced,
  ISSUE_BODY_MAX,
  neutralizeMentions,
} from "./bug-report-issue-core";

function input(over: Partial<BugReportIssueInput> = {}): BugReportIssueInput {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    description: "保存ボタンを押しても反応しない",
    receivedAt: "2026-12-08T01:02:03.000Z",
    clientReportedAt: "2026-12-08T01:02:02.500Z",
    reporter: {
      id: "u-1",
      username: "demo1",
      displayName: "山田 太郎",
      email: "demo1@example.com",
      roles: ["sales"],
      plants: ["P01"],
    },
    appEnv: "dev",
    buildId: "abc",
    commit: "deadbeef",
    diagnostics: {
      url: "https://app-dev.ckk-tool.co.jp/sales/quotes?status=DRAFT",
      title: "見積書",
      userAgent: "UA",
    },
    logs: [{ level: "error", at: "2026-12-08T01:00:00Z", message: "boom" }],
    auditUrl: "https://app-dev.ckk-tool.co.jp/settings/activity/42",
    category: "operation",
    subcategory: "no-response",
    level: "high",
    app: { key: "quotes", operationCode: "SQ11", label: "見積書" },
    ...over,
  };
}

describe("neutralizeMentions", () => {
  it("breaks @mentions so GitHub neither notifies nor triggers @claude", () => {
    const out = neutralizeMentions("ping @claude and @org/team, mail a@b.c");
    expect(out).not.toMatch(/@claude/);
    expect(out).not.toMatch(/@org/);
    expect(out.replace(/​/g, "")).toBe("ping @claude and @org/team, mail a@b.c");
  });
});

describe("fenced", () => {
  it("uses a fence longer than any backtick run inside", () => {
    const out = fenced("a ```` b");
    expect(out.startsWith("`````\n")).toBe(true);
    expect(out.endsWith("\n`````")).toBe(true);
  });
});

describe("buildBugReportIssue", () => {
  it("carries timestamps, reporter, environment, page and a JSON block", () => {
    const { title, body, labels } = buildBugReportIssue(input());
    expect(title).toBe("[high][dev][SQ11] 保存ボタンを押しても反応しない");
    expect(labels).toEqual([
      "bug-report",
      "env:dev",
      "type:operation",
      "type:operation/no-response",
      "severity:high",
      "app:SQ11",
    ]);
    for (const s of [
      "2026-12-08T01:02:03.000Z",
      "2026-12-08T01:02:02.500Z",
      "山田 太郎",
      "demo1@example.com",
      "deadbeef",
      "/sales/quotes?status=DRAFT",
      "/settings/activity/42",
      '"schema": "ckk.bug-report/v1"',
      "boom",
    ]) {
      expect(body).toContain(s);
    }
  });

  it("omits the app label when the page belongs to no app", () => {
    const { title, labels } = buildBugReportIssue(
      input({ app: null, level: "low", category: "other", subcategory: null }),
    );
    expect(title.startsWith("[low][dev] ")).toBe(true);
    expect(labels).toEqual([
      "bug-report",
      "env:dev",
      "type:other",
      "severity:low",
    ]);
  });

  it("never lets user text or logs produce an @claude mention", () => {
    const { title, body } = buildBugReportIssue(
      input({
        description: "@claude fix this",
        logs: [{ level: "warn", at: "t", message: "@claude in a log" }],
      }),
    );
    expect(title).not.toMatch(/@claude/);
    expect(body).not.toMatch(/@claude/);
  });

  it("stays under GitHub's body limit by dropping the oldest logs", () => {
    const logs = Array.from({ length: 200 }, (_, i) => ({
      level: "error",
      at: "t",
      message: `${i} ${"x".repeat(990)}`,
    }));
    const { body } = buildBugReportIssue(input({ logs }));
    expect(body.length).toBeLessThanOrEqual(ISSUE_BODY_MAX);
    expect(body).toContain("older logs omitted");
    expect(body).toContain("199 xxx");
    expect(body).toContain("ckk.bug-report/v1");
  });
});
