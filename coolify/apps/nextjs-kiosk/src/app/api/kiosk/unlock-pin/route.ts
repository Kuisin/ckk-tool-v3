/**
 * GET /api/kiosk/unlock-pin — メンテナンス退出 PIN の取得（端末 Cookie 認証）。
 *
 * PIN は全端末共通で system_settings（kiosk.unlock_pin）に保持され、
 * pg_cron が毎日 4:00 に自動更新する。専用アプリ（v0.5.3+）は 1 時間ごと +
 * メンテナンスダイアログ表示時にこれを取得してローカルに保存し、
 * BuildConfig の PIN はフォールバックとしてのみ使う。
 *
 * 端末行に**受け渡しの記録**を残す（unlock_pin_synced_at と、その PIN の
 * rotated_at）。端末はローカルに PIN を持つので、これが無いと管理側から
 * 「その端末がいま何を保持しているか」を決められない。401/404 では書かない。
 *
 * **記録するのは端末が保存を確かめてから**（v0.6.1+ — `X-Kiosk-Pin-Ack: 1`）:
 *   GET  → { pin, rotatedAt }（ここでは記録しない）
 *   POST → { rotatedAt, digest }（端末が保存した値を読み直して作った digest）
 *          現行値と一致したときだけ記録する（lib/unlock-pin-core.ts）。
 * 送った時点で記録すると、応答が途中で切れた・保存に失敗した端末まで
 * 「受け取った」ことになり、KD11 が端末の受け付けない PIN を出してしまう。
 * ヘッダの無い旧 APK は従来どおり GET で記録する（ack を送らないため）。
 *
 * kiosk ロールは PIN の履歴表（kiosk_unlock_pins）を読めない（grants.sql）ので、
 * ack は**現行値とだけ**突き合わせる。受け取った直後に更新が挟まった ack は
 * STALE として記録せず、WS の合図（ws-server）で次の同期を促す。
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { attestSecret } from "@/lib/attest-core";
import { prisma } from "@/lib/db";
import { getDevice } from "@/lib/kiosk-auth";
import {
  attemptContext,
  deny,
  denyDevice,
  recordKioskFailure,
} from "@/lib/kiosk-login-log";
import { PIN_ACK_HEADER, verifyPinAck } from "@/lib/unlock-pin-core";

/** 端末 Cookie + アテステーションの確認（GET / POST 共通）。 */
async function authorizeDevice(req: Request) {
  const device = await getDevice();
  if (!device.ok) {
    return {
      ok: false as const,
      res: denyDevice(attemptContext(req, null), device.reason, "DEVICE_LINK"),
    };
  }
  const ctx = attemptContext(req, device.device);
  // **端末 Cookie だけでは渡さない。** この PIN は全端末共通で Android の設定
  // 画面を開く鍵なので、Web 側（KD11）では承認つきの特権操作にしてある。
  // 端末側は「専用アプリが端末鍵で署名した証拠（attest Cookie, 12h）」を
  // 持つ相手にだけ渡す。ブラウザでタブレットの Cookie を使い回しても、
  // 盗まれた端末 UUID から H2 の経路でトークンを取っても、ここは通らない。
  // 専用アプリの PinSync は WebView の Cookie をそのまま送り、403 なら
  // 自分でアテステーションをやり直してから再試行する（v0.6.1+）。
  if (!attestSecret()) {
    recordKioskFailure(ctx, "ATTEST_NOT_CONFIGURED", { method: "DEVICE_LINK" });
    return {
      ok: false as const,
      res: NextResponse.json({ ok: false }, { status: 503 }),
    };
  }
  if (!device.device.attested) {
    return {
      ok: false as const,
      res: deny(ctx, "NOT_ATTESTED", 403, { method: "DEVICE_LINK" }),
    };
  }
  return { ok: true as const, deviceId: device.device.id };
}

async function currentPin() {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "kiosk.unlock_pin" },
  });
  const pin = row && typeof row.value === "string" ? row.value : null;
  return row && pin ? { pin, rotatedAt: row.updatedAt } : null;
}

async function recordReceipt(deviceId: string, rotatedAt: Date) {
  // 記録に失敗しても端末は締め出さない（次の同期で埋まる）
  try {
    await prisma.kioskDevice.update({
      where: { id: deviceId },
      data: { unlockPinSyncedAt: new Date(), unlockPinRotatedAt: rotatedAt },
    });
  } catch {
    // noop
  }
}

export async function GET(req: Request) {
  const auth = await authorizeDevice(req);
  if (!auth.ok) return auth.res;
  const current = await currentPin();
  if (!current) return NextResponse.json({ ok: false }, { status: 404 });

  // 旧 APK（ack を送らない）は渡した時点で記録する — 従来の挙動
  if (req.headers.get(PIN_ACK_HEADER) !== "1") {
    await recordReceipt(auth.deviceId, current.rotatedAt);
  }

  return NextResponse.json({
    ok: true,
    pin: current.pin,
    // ack の digest に使う。端末はこの文字列をそのまま返す（整形しない）
    rotatedAt: current.rotatedAt.toISOString(),
  });
}

const ackSchema = z.object({
  rotatedAt: z.string().min(1).max(40),
  digest: z.string().regex(/^[0-9a-fA-F]{64}$/),
});

/** 端末が PIN を保存できたことの確認（v0.6.1+）。 */
export async function POST(req: Request) {
  const auth = await authorizeDevice(req);
  if (!auth.ok) return auth.res;
  const parsed = ackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, state: "BAD_REQUEST" },
      { status: 400 },
    );
  }
  const current = await currentPin();
  if (!current) return NextResponse.json({ ok: false }, { status: 404 });

  const verdict = verifyPinAck({
    ackRotatedAt: parsed.data.rotatedAt,
    ackDigest: parsed.data.digest,
    currentPin: current.pin,
    currentRotatedAt: current.rotatedAt,
  });
  if (verdict !== "OK") {
    // STALE: 受け取った後に更新された → 端末は取り直す（409 で合図）
    // MISMATCH: 保存した値が違う → 記録しない（KD11 は前の記録のまま）
    return NextResponse.json({ ok: false, state: verdict }, { status: 409 });
  }
  await recordReceipt(auth.deviceId, current.rotatedAt);
  return NextResponse.json({ ok: true, state: "OK" });
}

export const dynamic = "force-dynamic";
