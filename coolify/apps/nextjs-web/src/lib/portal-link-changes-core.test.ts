import { describe, expect, it } from "vitest";
import { latestExtension, linkChangeIssue } from "./portal-link-changes-core";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-04T00:00:00Z");
const live = {
  expiresAt: new Date(now.getTime() + 10 * DAY),
  revokedAt: null,
  suspendedAt: null,
};
const at = (d: number) => new Date(now.getTime() + d * DAY);

describe("linkChangeIssue", () => {
  it("理由は必須（申請時）", () => {
    expect(linkChangeIssue("DELETE", live, null, " ", now)).toBe(
      "reasonRequired",
    );
  });

  it("延長: 今より長く、いまから 180 日以内", () => {
    expect(linkChangeIssue("EXTEND", live, at(30), "x", now)).toBeNull();
    expect(linkChangeIssue("EXTEND", live, at(5), "x", now)).toBe("notLonger");
    expect(linkChangeIssue("EXTEND", live, at(181), "x", now)).toBe(
      "beyondMax",
    );
  });

  it("短縮: 今より短く、未来", () => {
    expect(linkChangeIssue("SHORTEN", live, at(3), "x", now)).toBeNull();
    expect(linkChangeIssue("SHORTEN", live, at(20), "x", now)).toBe(
      "notShorter",
    );
    expect(linkChangeIssue("SHORTEN", live, at(-1), "x", now)).toBe("inPast");
  });

  it("失効済み・期限切れには申請できない", () => {
    expect(
      linkChangeIssue("DELETE", { ...live, revokedAt: now }, null, "x", now),
    ).toBe("alreadyRevoked");
    expect(
      linkChangeIssue(
        "EXTEND",
        { ...live, expiresAt: at(-1) },
        at(5),
        "x",
        now,
      ),
    ).toBe("alreadyExpired");
  });

  it("削除の申請中（止めてある）は他の申請を受けないが、削除の適用は通す", () => {
    const suspended = { ...live, suspendedAt: now };
    expect(linkChangeIssue("EXTEND", suspended, at(30), "x", now)).toBe(
      "suspended",
    );
    expect(
      linkChangeIssue("DELETE", suspended, null, "", now, true),
    ).toBeNull();
  });

  it("期限切れのリンクも削除はできる", () => {
    expect(
      linkChangeIssue("DELETE", { ...live, expiresAt: at(-1) }, null, "x", now),
    ).toBeNull();
  });

  it("latestExtension は 180 日の 1 分手前", () => {
    expect(latestExtension(now).getTime()).toBe(
      now.getTime() + 180 * DAY - 60_000,
    );
  });
});
