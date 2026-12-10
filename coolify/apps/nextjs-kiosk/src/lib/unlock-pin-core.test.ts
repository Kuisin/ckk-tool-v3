import { describe, expect, it } from "vitest";
import {
  PIN_NUDGE_INTERVAL_MS,
  pinAckDigest,
  sameMillisecond,
  shouldNudge,
  verifyPinAck,
} from "./unlock-pin-core";

describe("pinAckDigest", () => {
  it("is the fixed vector the Android side (PinSync.ackDigest) must reproduce", () => {
    // 端末側と食い違うと ack が全て MISMATCH になり、どの端末も「受け取った」に
    // ならない。値を変えるなら PinSync.kt と同時に。
    // = printf 'ckk-kiosk-unlock-pin\n2026-12-07T19:00:01.213Z\n123456' | shasum -a 256
    expect(pinAckDigest("2026-12-07T19:00:01.213Z", "123456")).toBe(
      "e7b010f9dc33823d274daaa855f6f255f97af53a8dc8f2696b2faed27eb4284e",
    );
    expect(pinAckDigest("2026-12-07T19:00:01.213Z", "123456")).not.toBe(
      pinAckDigest("2026-12-07T19:00:01.213Z", "123457"),
    );
  });
});

describe("sameMillisecond", () => {
  it("matches a µs DB value against its ms-truncated JS copy", () => {
    // DB: 19:00:00.922799 → Prisma: .922
    expect(
      sameMillisecond("2026-09-01T19:00:00.922Z", new Date(1788289200922)),
    ).toBe(true);
    expect(
      sameMillisecond("2026-09-01T19:00:00.923Z", "2026-09-01T19:00:00.922Z"),
    ).toBe(false);
    expect(sameMillisecond("garbage", "2026-09-01T19:00:00.922Z")).toBe(false);
  });
});

describe("verifyPinAck", () => {
  const current = new Date("2026-12-07T19:00:01.213Z");
  const rotatedAt = current.toISOString();

  it("accepts the digest of the current PIN", () => {
    expect(
      verifyPinAck({
        ackRotatedAt: rotatedAt,
        ackDigest: pinAckDigest(rotatedAt, "123456"),
        currentPin: "123456",
        currentRotatedAt: current,
      }),
    ).toBe("OK");
  });

  it("accepts an upper-case digest", () => {
    expect(
      verifyPinAck({
        ackRotatedAt: rotatedAt,
        ackDigest: pinAckDigest(rotatedAt, "123456").toUpperCase(),
        currentPin: "123456",
        currentRotatedAt: current,
      }),
    ).toBe("OK");
  });

  it("refuses a device that stored a different value", () => {
    expect(
      verifyPinAck({
        ackRotatedAt: rotatedAt,
        ackDigest: pinAckDigest(rotatedAt, "000000"),
        currentPin: "123456",
        currentRotatedAt: current,
      }),
    ).toBe("MISMATCH");
  });

  it("calls an ack for an older rotation stale (PIN changed meanwhile)", () => {
    const old = "2026-12-06T19:00:00.822Z";
    expect(
      verifyPinAck({
        ackRotatedAt: old,
        ackDigest: pinAckDigest(old, "999999"),
        currentPin: "123456",
        currentRotatedAt: current,
      }),
    ).toBe("STALE");
  });
});

describe("shouldNudge", () => {
  it("nudges at most once per interval", () => {
    expect(shouldNudge(undefined, 1000)).toBe(true);
    expect(shouldNudge(1000, 1000 + PIN_NUDGE_INTERVAL_MS - 1)).toBe(false);
    expect(shouldNudge(1000, 1000 + PIN_NUDGE_INTERVAL_MS)).toBe(true);
  });
});
