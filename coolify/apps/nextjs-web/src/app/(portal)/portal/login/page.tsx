/**
 * /portal/login — 取引先ポータルのログイン（パスワードなし）。
 *
 * 事前登録されたメールアドレスへ確認コードを送る。メールが受け取れないときは
 * バックアップコード（管理者が事前に発行して手渡ししたもの）で入れる。
 *
 * 既にセッションがあればポータルの入口へ流す。
 *
 * ■ `?a=<前埋め用の値>` で入力欄を前埋めする
 * ご利用案内 PDF（api/pdf/portal-guide）の QR と案内メールのリンクがこの形で
 * 来る。携帯で自分のアドレスを打つのは案内のいちばんの脱落点なので、埋めておく。
 * 値はアカウントごとのランダムな文字列（portal_accounts.login_hint）で、
 * **URL に生のアドレスを載せない**ため（アクセスログ・履歴・転送先に残る）。
 * 有効なアカウントの値だけを引く。アドレスを変えると値も作り直される。
 *
 * **資格情報ではない。** 前埋めは入力欄に置くだけで、確認コードは登録された
 * アドレスへ送られる ⇒ URL を拾った第三者は何も進められない。応答も従来どおり
 * 登録の有無で変わらない。
 *
 * 以前の `?e=<アドレス>` も読む — 既に刷って渡した案内の QR を無効にしない
 * ため（新しい案内はもう作らない）。アドレスの形をしていない値は捨てる
 * （`isPlausibleEmail`）— 入力欄に任意の文字列を出せると、案内文に見せかけた
 * 細工を画面に載せられる。
 */

import { redirect } from "next/navigation";
import { PortalLoginForm } from "@/components/portal/PortalLoginForm";
import { prisma } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { isLoginHint, isPlausibleEmail } from "@/lib/portal-guide-core";
import { requirePortalFeature } from "@/lib/portal-page";

export const dynamic = "force-dynamic";

export default async function PortalLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string | string[]; e?: string | string[] }>;
}) {
  requirePortalFeature();
  const session = await getPortalSession();
  if (session) redirect("/portal");

  const params = await searchParams;
  const first = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
  const initialEmail =
    (await emailForLoginHint(first(params.a))) ??
    (isPlausibleEmail(first(params.e)) ? first(params.e) : "");

  return <PortalLoginForm initialEmail={initialEmail} />;
}

/** 前埋め用の値からアドレスを引く。有効なアカウントの値だけ（無ければ null）。 */
async function emailForLoginHint(hint: string): Promise<string | null> {
  if (!isLoginHint(hint)) return null;
  const account = await prisma.portalAccount.findUnique({
    where: { loginHint: hint },
    select: { email: true, isActive: true },
  });
  return account?.isActive ? account.email : null;
}
