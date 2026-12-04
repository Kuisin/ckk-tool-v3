import { describe, expect, it } from "vitest";
import { dispatchStage, maskIp, stageOfAction } from "./dispatch-status-core";

const sent = [{ status: "SENT" }];

describe("dispatchStage", () => {
  it("送っていなければ未送付、全部失敗なら失敗", () => {
    expect(
      dispatchStage({ deliveries: [], actions: [], allLinksDead: false }),
    ).toBe("NOT_SENT");
    expect(
      dispatchStage({
        deliveries: [{ status: "FAILED" }],
        actions: [],
        allLinksDead: false,
      }),
    ).toBe("FAILED");
  });

  it("一番先まで進んだ出来事で決まる（順不同）", () => {
    expect(
      dispatchStage({
        deliveries: sent,
        actions: ["PDF_VIEW", "MAIL_OPEN", "LINK_OPEN", "VERIFIED", "VIEW"],
        allLinksDead: false,
      }),
    ).toBe("PDF");
    expect(
      dispatchStage({
        deliveries: sent,
        actions: ["LINK_OPEN", "OTP_FAILED"],
        allLinksDead: false,
      }),
    ).toBe("LINK_OPENED");
  });

  it("自動取得・拒否・誤りは進めない", () => {
    expect(
      dispatchStage({
        deliveries: sent,
        actions: ["MAIL_AUTO", "DENIED_EXPIRED", "OTP_FAILED"],
        allLinksDead: false,
      }),
    ).toBe("SENT");
  });

  it("読まれないまま全リンクが切れたら期限切れ", () => {
    expect(
      dispatchStage({
        deliveries: sent,
        actions: ["MAIL_OPEN"],
        allLinksDead: true,
      }),
    ).toBe("EXPIRED");
    expect(
      dispatchStage({
        deliveries: sent,
        actions: ["VIEW"],
        allLinksDead: true,
      }),
    ).toBe("VIEWED");
  });

  it("ポータルのアカウントから見られていれば送っていなくても閲覧", () => {
    expect(
      dispatchStage({ deliveries: [], actions: ["VIEW"], allLinksDead: false }),
    ).toBe("VIEWED");
  });

  it("stageOfAction", () => {
    expect(stageOfAction("DOWNLOAD")).toBe("PDF");
    expect(stageOfAction("MAIL_AUTO")).toBeNull();
  });
});

describe("maskIp", () => {
  it("v4 / v6 / 空", () => {
    expect(maskIp("203.0.113.42")).toBe("203.0.113.*");
    expect(maskIp("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe(
      "2001:db8:85a3:8d3:*",
    );
    expect(maskIp(null)).toBeNull();
  });
});
