/**
 * unlock-pin-core.ts — メンテナンス退出 PIN の受け渡し確認（純ロジック）。
 *
 * 端末（Android ラッパー PinSync）は PIN を**ローカルに保持する**ので、管理側が
 * 「その端末がいま受け付ける PIN」を正しく言えるかどうかは、受け渡しの記録が
 * 本当に端末の保存と一致しているかに懸かっている。以前は GET で PIN を**送った
 * 時点**で記録していたため、応答が途中で切れた・端末が保存に失敗した場合でも
 * 「受け取った」ことになっていた。
 *
 * いまは 2 段:
 *   1. GET  /api/kiosk/unlock-pin（`X-Kiosk-Pin-Ack: 1`）→ { pin, rotatedAt }
 *   2. 端末が保存し、**保存した値を読み直して** digest を作り
 *      POST /api/kiosk/unlock-pin { rotatedAt, digest } で返す
 *   サーバーは現行値で同じ digest を作り、一致したときだけ記録する。
 *
 * digest は Android 側（PinSync.kt ackDigest）と**1 文字も違ってはいけない**:
 *   sha256_hex("ckk-kiosk-unlock-pin\n" + rotatedAt + "\n" + pin)
 * rotatedAt はサーバーが返した ISO 文字列をそのまま使う（端末側で整形しない）。
 */

import { createHash } from "node:crypto";

/** 新しい APK が付けるヘッダ — GET では記録せず、ack を待つ。 */
export const PIN_ACK_HEADER = "x-kiosk-pin-ack";

const DIGEST_PREFIX = "ckk-kiosk-unlock-pin";

export function pinAckDigest(rotatedAt: string, pin: string): string {
  return createHash("sha256")
    .update(`${DIGEST_PREFIX}\n${rotatedAt}\n${pin}`, "utf8")
    .digest("hex");
}

/**
 * 時刻の同一判定は**ミリ秒で**行う。DB は µs（timestamptz(6)）で持つが、Prisma /
 * JS の Date は ms に切り捨てる — 生の等号で引くと必ず外れる（KD11 の
 * 「この端末が保持している PIN」が常に空だった原因）。
 */
export function sameMillisecond(a: Date | string, b: Date | string): boolean {
  const ta = typeof a === "string" ? Date.parse(a) : a.getTime();
  const tb = typeof b === "string" ? Date.parse(b) : b.getTime();
  return (
    Number.isFinite(ta) &&
    Number.isFinite(tb) &&
    Math.floor(ta) === Math.floor(tb)
  );
}

export type PinAckVerdict = "OK" | "STALE" | "MISMATCH";

/**
 * 端末の ack を現行値と突き合わせる。
 *   STALE    — 端末が受け取った後に PIN が更新された（記録せず、次の同期で追いつく）
 *   MISMATCH — 同じ版なのに値が違う（保存に失敗・改ざん）。記録しない
 */
export function verifyPinAck(input: {
  ackRotatedAt: string;
  ackDigest: string;
  currentPin: string;
  currentRotatedAt: Date;
}): PinAckVerdict {
  if (!sameMillisecond(input.ackRotatedAt, input.currentRotatedAt)) {
    return "STALE";
  }
  const expected = pinAckDigest(input.ackRotatedAt, input.currentPin);
  return timingSafeHexEqual(expected, input.ackDigest.toLowerCase())
    ? "OK"
    : "MISMATCH";
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** 同じ端末へ同期の合図を送り直す最短間隔（ack が来ない端末を叩き続けない）。 */
export const PIN_NUDGE_INTERVAL_MS = 5 * 60 * 1000;

/** 合図を送るべきか（前回送った時刻が無いか、間隔を過ぎた）。 */
export function shouldNudge(lastNudgedAt: number | undefined, now: number) {
  return (
    lastNudgedAt === undefined || now - lastNudgedAt >= PIN_NUDGE_INTERVAL_MS
  );
}
