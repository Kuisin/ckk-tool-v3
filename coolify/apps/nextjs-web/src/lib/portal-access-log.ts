/**
 * portal-access-log.ts — 社外からの閲覧記録。server-only.
 *
 * ■ audit_logs には書かない
 * audit_logs.user_id は app.users への FK で、素朴に recordAudit を呼ぶと
 * getCurrentActorId() が system にフォールバックして**監査行が嘘をつく**
 * （社外の主体を正直に表現できない）。専用の表に分ける。
 *
 * ■ 社内の読み取りと違って全閲覧を残す
 * ZL11 の原則は「書類ごとの閲覧はゲートしない・横断検索だけゲートする」だが、
 * 社外アクセスでは「誰が何を見たか」こそが問い。保持期間は 400 日
 * （portal-cron.sql。login_attempts の失敗側と同じ）。
 */

import "server-only";

import { toDocRef } from "@/lib/doc-ref";
import { prisma } from "./db";
import type { PortalAccessResourceType } from "./portal-access-core";
import type { PortalSession } from "./portal-auth";

/**
 * 記録する出来事（action — VARCHAR(16)）。送付状況（書類の「送付」タブ）と分析が読む。
 *
 *   VIEW / PDF_VIEW / DOWNLOAD … 書類の画面を見た / PDF を開いた / 保存した
 *   LINK_OPEN        … 書類リンクを開いた（本人確認の前。メールの安全確認が
 *                      先読みしただけでも数えうる — 目安）
 *   OTP_SENT / OTP_FAILED / OTP_LOCKED … 確認コードを送った / 違った / 試行の上限
 *   VERIFIED         … 本人確認が通った（リンクのみのリンクは開いた時点）
 *   DENIED_EXPIRED / DENIED_REVOKED / DENIED_EXHAUSTED … 使えないリンクを開こうとした
 *   MAIL_OPEN        … メールの開封の目安（1×1 の画像）
 *   MAIL_AUTO        … 同じ画像の自動取得（送信直後 — 受信側の先読み）。開封に数えない
 */
export type PortalAccessAction =
  | "VIEW"
  | "PDF_VIEW"
  | "DOWNLOAD"
  | "LINK_OPEN"
  | "OTP_SENT"
  | "OTP_FAILED"
  | "OTP_LOCKED"
  | "VERIFIED"
  | "DENIED_EXPIRED"
  | "DENIED_REVOKED"
  | "DENIED_EXHAUSTED"
  | "MAIL_OPEN"
  | "MAIL_AUTO";

/** 1 件残す。**失敗しても呼び出し側に伝播させない**（閲覧を止めない）。 */
export async function recordPortalAccess(input: {
  session: PortalSession;
  resourceType: PortalAccessResourceType;
  resourceId: string;
  action: PortalAccessAction;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    // 書類は法人コード付きの参照で残す（lib/doc-ref-core.ts）。書類が引けない
    // ＝ 見せたものが無いので、残す行も無い。
    const resourceId = await toDocRef(input.resourceType, input.resourceId);
    if (resourceId == null) return;
    await prisma.portalAccessLog.create({
      data: {
        portalAccountId: input.session.accountId,
        linkId: input.session.linkId,
        resourceType: input.resourceType,
        resourceId,
        action: input.action,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
      },
      // 社外向けポータルの DB ロールはこの表を「書くだけ」（読めるのは id だけ —
      // shared-db/sql/grants.sql）。全列を返させると RETURNING で落ち、下の catch が
      // 黙って飲むので、記録が 1 行も残らなくなる。
      select: { id: true },
    });
  } catch {
    // 記録の失敗で画面を落とさない（login_attempts と同じ割り切り）。
  }
}

/**
 * 書類リンクに結びつく出来事を 1 件残す（リンクを開いた・確認コード・拒否など）。
 * 書類は保存形の参照（docRef）で受ける — リンクの行が持っている値そのもの。
 * **失敗しても呼び出し側に伝播させない**。
 */
export async function recordLinkEvent(input: {
  linkId: string;
  resourceType: string;
  docRef: string;
  action: PortalAccessAction;
  portalAccountId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    await prisma.portalAccessLog.create({
      data: {
        portalAccountId: input.portalAccountId ?? null,
        linkId: input.linkId,
        resourceType: input.resourceType,
        resourceId: input.docRef,
        action: input.action,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
      },
      select: { id: true },
    });
  } catch {
    // 記録の失敗で画面を落とさない。
  }
}

/** 送信直後のこの時間内の取得は、受信側の自動取得（先読み）とみなす。 */
const MAIL_AUTO_WINDOW_MS = 60_000;
/** 同じ送付の開封はこの間隔に 1 回だけ記録する（洪水で表を膨らませない）。 */
const MAIL_OPEN_MIN_INTERVAL_MS = 60_000;

/**
 * 開封の目安（/portal/m/<トークン>）。トークンのハッシュで送付を引き、記録する。
 * 引けなくても何も返さない（呼び出し側は常に同じ画像を返す — 存在を漏らさない）。
 */
export async function recordMailOpen(input: {
  tokenHash: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    const d = await prisma.documentMailDelivery.findUnique({
      where: { openTokenHash: input.tokenHash },
      select: {
        id: true,
        resourceType: true,
        resourceId: true,
        linkId: true,
        sentAt: true,
      },
    });
    if (!d) return;
    const now = new Date();
    // 条件付き UPDATE で間隔を守る（読んでから書く隙間を作らない）。
    const bumped = await prisma.documentMailDelivery.updateMany({
      where: {
        id: d.id,
        OR: [
          { lastOpenedAt: null },
          {
            lastOpenedAt: {
              lt: new Date(now.getTime() - MAIL_OPEN_MIN_INTERVAL_MS),
            },
          },
        ],
      },
      data: { lastOpenedAt: now, openCount: { increment: 1 } },
    });
    if (bumped.count === 0) return;
    const auto = now.getTime() - d.sentAt.getTime() < MAIL_AUTO_WINDOW_MS;
    await prisma.portalAccessLog.create({
      data: {
        linkId: d.linkId,
        deliveryId: d.id,
        resourceType: d.resourceType,
        resourceId: d.resourceId,
        action: auto ? "MAIL_AUTO" : "MAIL_OPEN",
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
      },
      select: { id: true },
    });
  } catch {
    // 記録の失敗で画像の応答を変えない。
  }
}
