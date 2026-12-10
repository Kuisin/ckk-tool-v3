import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { bugReportAppManifest, createAppJwt } = await import("./github-app");

describe("createAppJwt", () => {
  it("signs an RS256 JWT GitHub accepts (iss = app id, ≤10 min, clock skew allowance)", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
    const now = Date.UTC(2026, 11, 8, 0, 0, 0);
    const jwt = createAppJwt("12345", pem, now);
    const [h, p, sig] = jwt.split(".");

    const header = JSON.parse(Buffer.from(h, "base64url").toString());
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(header).toEqual({ alg: "RS256", typ: "JWT" });
    expect(payload.iss).toBe("12345");
    expect(payload.iat).toBe(now / 1000 - 60);
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(600);
    expect(payload.exp).toBeGreaterThan(now / 1000);

    const v = createVerify("RSA-SHA256");
    v.update(`${h}.${p}`);
    expect(v.verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
  });
});

describe("bugReportAppManifest", () => {
  it("asks only for issues:write and points GitHub back to this app", () => {
    const m = bugReportAppManifest({
      name: "CKK Tool Bug Reporter dev",
      baseUrl: "https://app-dev.ckk-tool.co.jp",
    });
    expect(m.default_permissions).toEqual({
      issues: "write",
      metadata: "read",
    });
    expect(m.public).toBe(false);
    expect(m.redirect_url).toBe(
      "https://app-dev.ckk-tool.co.jp/api/github-app/callback",
    );
    expect(m.setup_url).toBe(
      "https://app-dev.ckk-tool.co.jp/api/github-app/setup",
    );
    expect((m.hook_attributes as { active: boolean }).active).toBe(false);
  });
});
