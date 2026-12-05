/**
 * portal-profile.ts — ログイン中の取引先アカウントの最小限の情報。server-only.
 *
 * ホームと画面上部に「どの会社の・誰として」入っているかを出すためのもの。
 * 以前は担当者の名前（「〇〇 様」）しか出ず、同じ人が複数の取引先の
 * アカウントを持つ場合や、支店のアカウントでは、いまどの会社として見ているかが
 * 分からなかった。
 *
 * **出すのは取引先自身が知っている情報だけ**: 会社名（支店なら親会社名も）・
 * 担当者名・ログインに使うメールアドレス。社内の管理情報（取引先コード・与信・
 * 締日・弊社の営業担当など）は出さない。ポータルの DB ロールは portal_accounts と
 * business_partners を読める（grants.sql）ので、権限は増やしていない。
 */
import "server-only";

import { cache } from "react";
import { prisma } from "./db";
import type { PortalSession } from "./portal-auth";

export interface PortalProfile {
  /** 取引先の会社名（支店ならその支店の名前）。 */
  companyName: string;
  /** 支店のアカウントのときの親会社名。本社なら null。 */
  parentName: string | null;
  /** 担当者名（アカウントの表示名）。 */
  displayName: string;
  /** ログインに使うメールアドレス（本人のもの）。 */
  email: string;
}

function ja(name: unknown): string {
  const v = name as Record<string, string> | null | undefined;
  if (!v) return "";
  // ポータルの画面は日本語が既定（取引先ごとの言語は書類の側が持つ）。
  return v.ja || Object.values(v).find(Boolean) || "";
}

/** 通常ログインのときだけ返す（書類リンクのセッションには会社の情報を出さない）。 */
export const portalProfile = cache(
  async (session: PortalSession | null): Promise<PortalProfile | null> => {
    if (!session?.accountId) return null;
    try {
      const account = await prisma.portalAccount.findUnique({
        where: { id: session.accountId },
        select: {
          displayName: true,
          email: true,
          bp: { select: { name: true, parent: { select: { name: true } } } },
        },
      });
      if (!account) return null;
      return {
        companyName: ja(account.bp.name),
        parentName: account.bp.parent ? ja(account.bp.parent.name) : null,
        displayName: account.displayName,
        email: account.email,
      };
    } catch {
      // 読めなくても画面は落とさない（名前が出ないだけ）。
      return null;
    }
  },
);
