import { describe, expect, it } from "vitest";
import {
  challengeCodeDeliverable,
  digitsOnly,
  generateNumericCode,
  isPortalChallengeUsable,
  isPortalLinkExpiryAllowed,
  isPortalSessionAlive,
  PORTAL_IDLE_TIMEOUT_MS,
  PORTAL_LINK_MAX_TTL_MS,
  PORTAL_OTP_MAX_ATTEMPTS,
  PORTAL_SESSION_TTL_MS,
  portalIdleRemainingMs,
  portalLinkDenyReason,
} from "./portal-auth-core";

const NOW = new Date("2026-09-01T00:00:00Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

describe("isPortalSessionAlive", () => {
  const fresh = {
    expiresAt: at(PORTAL_SESSION_TTL_MS),
    lastActivityAt: NOW,
  };

  it("期限内・活動直後なら有効", () => {
    expect(
      isPortalSessionAlive(NOW, fresh.expiresAt, fresh.lastActivityAt, null),
    ).toBe(true);
  });

  it("失効印があれば無効（期限が残っていても）", () => {
    expect(
      isPortalSessionAlive(NOW, fresh.expiresAt, fresh.lastActivityAt, NOW),
    ).toBe(false);
  });

  it("ハード期限を過ぎたら無効", () => {
    const now = at(PORTAL_SESSION_TTL_MS);
    expect(isPortalSessionAlive(now, fresh.expiresAt, now, null)).toBe(false);
  });

  it("アイドル窓を過ぎたら無効（ハード期限が残っていても）", () => {
    const now = at(PORTAL_IDLE_TIMEOUT_MS);
    expect(
      isPortalSessionAlive(now, at(PORTAL_SESSION_TTL_MS), NOW, null),
    ).toBe(false);
  });

  it("アイドル窓ぎりぎり手前は有効", () => {
    const now = at(PORTAL_IDLE_TIMEOUT_MS - 1);
    expect(
      isPortalSessionAlive(now, at(PORTAL_SESSION_TTL_MS), NOW, null),
    ).toBe(true);
  });
});

describe("portalIdleRemainingMs", () => {
  it("負にならない", () => {
    expect(portalIdleRemainingMs(at(PORTAL_IDLE_TIMEOUT_MS * 2), NOW)).toBe(0);
  });
  it("経過ぶん減る", () => {
    expect(portalIdleRemainingMs(at(1000), NOW)).toBe(
      PORTAL_IDLE_TIMEOUT_MS - 1000,
    );
  });
});

describe("isPortalChallengeUsable", () => {
  const base = { expiresAt: at(10 * 60_000), consumedAt: null, attempts: 0 };

  it("新しいチャレンジは使える", () => {
    expect(isPortalChallengeUsable(NOW, base)).toBe(true);
  });

  it("使用済みは使えない", () => {
    expect(isPortalChallengeUsable(NOW, { ...base, consumedAt: NOW })).toBe(
      false,
    );
  });

  it("期限切れは使えない", () => {
    expect(isPortalChallengeUsable(at(10 * 60_000), base)).toBe(false);
  });

  it("試行上限に達したら使えない", () => {
    expect(
      isPortalChallengeUsable(NOW, {
        ...base,
        attempts: PORTAL_OTP_MAX_ATTEMPTS,
      }),
    ).toBe(false);
  });
});

describe("portalLinkDenyReason", () => {
  const live = {
    expiresAt: at(60_000),
    revokedAt: null,
    maxUses: null,
    useCount: 0,
  };

  it("有効なら null", () => {
    expect(portalLinkDenyReason(NOW, live)).toBeNull();
  });

  it("失効が最優先（期限も回数も残っていても）", () => {
    expect(portalLinkDenyReason(NOW, { ...live, revokedAt: NOW })).toBe(
      "REVOKED",
    );
  });

  it("期限切れ", () => {
    expect(portalLinkDenyReason(at(60_000), live)).toBe("EXPIRED");
  });

  it("使用回数を使い切った", () => {
    expect(
      portalLinkDenyReason(NOW, { ...live, maxUses: 1, useCount: 1 }),
    ).toBe("EXHAUSTED");
  });

  it("maxUses が null なら回数では切れない", () => {
    expect(
      portalLinkDenyReason(NOW, { ...live, maxUses: null, useCount: 9999 }),
    ).toBeNull();
  });
});

describe("isPortalLinkExpiryAllowed", () => {
  it("過去は不可", () => {
    expect(isPortalLinkExpiryAllowed(NOW, at(-1))).toBe(false);
  });
  it("現在ちょうども不可（0 秒のリンクを作らない）", () => {
    expect(isPortalLinkExpiryAllowed(NOW, NOW)).toBe(false);
  });
  it("上限ちょうどは可", () => {
    expect(isPortalLinkExpiryAllowed(NOW, at(PORTAL_LINK_MAX_TTL_MS))).toBe(
      true,
    );
  });
  it("上限超えは不可", () => {
    expect(isPortalLinkExpiryAllowed(NOW, at(PORTAL_LINK_MAX_TTL_MS + 1))).toBe(
      false,
    );
  });
});

describe("challengeCodeDeliverable", () => {
  it("有効なアカウントには送る", () => {
    expect(
      challengeCodeDeliverable({ accountActive: true, linkId: null }),
    ).toBe(true);
  });
  it("書類リンクの依頼はアカウントが無くても送る（宛先はリンクが決めている）", () => {
    expect(
      challengeCodeDeliverable({ accountActive: false, linkId: "l1" }),
    ).toBe(true);
  });
  it("ログイン画面の未登録アドレスには送らない（デコイ）", () => {
    expect(
      challengeCodeDeliverable({ accountActive: false, linkId: null }),
    ).toBe(false);
  });
});

describe("generateNumericCode", () => {
  it("数字だけで指定の桁（自動入力が拾える形）", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateNumericCode(8)).toMatch(/^[0-9]{8}$/);
    }
  });
  it("偏らない（各桁で 0〜9 がおおむね均等に出る）", () => {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 2000; i++)
      for (const c of generateNumericCode(8)) counts[Number(c)]++;
    // 16000 文字 / 10 = 1600 前後。±20% に収まること（偏りの検出には十分）。
    for (const n of counts) {
      expect(n).toBeGreaterThan(1280);
      expect(n).toBeLessThan(1920);
    }
  });
});

describe("digitsOnly", () => {
  it("貼り付け・自動入力の区切りを落とす", () => {
    expect(digitsOnly(" 1234-5678 ")).toBe("12345678");
    expect(digitsOnly("１２34")).toBe("34");
  });
});
