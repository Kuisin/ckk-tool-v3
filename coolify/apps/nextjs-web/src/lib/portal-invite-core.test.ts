import { describe, expect, it } from "vitest";
import { buildPortalInviteMail } from "./portal-invite-core";

const t = (k: string, v?: Record<string, unknown>) =>
  v ? `${k}${JSON.stringify(v)}` : k;
const base = {
  partnerName: "株式会社テスト",
  contactName: "鈴木",
  loginUrl: "https://app-ex.example/portal/login?email=a%40x.jp",
  scopeLines: ["請求書"],
  salesRepName: "佐藤",
  salesRepEmail: "sato@ckk.example",
};

describe("buildPortalInviteMail", () => {
  it("宛名・ログイン URL・見られるもの・連絡先を載せる", () => {
    const m = buildPortalInviteMail(base, t);
    expect(m.subject).toBe("subject");
    expect(m.text).toContain(base.loginUrl);
    expect(m.text).toContain('bullet{"text":"請求書"}');
    expect(m.text).toContain('contactWithEmail{"name":"佐藤"');
    expect(m.html).toContain(
      `<a href="${base.loginUrl.replace(/&/g, "&amp;")}"`,
    );
  });

  it("見られるものが無ければ節ごと出さない・営業が居なければ連絡先も出さない", () => {
    const m = buildPortalInviteMail(
      { ...base, scopeLines: [], salesRepName: null, salesRepEmail: null },
      t,
    );
    expect(m.text).not.toContain("scopeHeading");
    expect(m.text).not.toContain("contact");
  });

  it("本文は HTML として安全（宛名をエスケープ）", () => {
    const m = buildPortalInviteMail({ ...base, contactName: "<b>x</b>" }, t);
    expect(m.html).not.toContain("<b>x</b>");
  });
});
