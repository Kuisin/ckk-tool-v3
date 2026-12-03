/**
 * portal-company.ts — 取引先ポータルのフッターに出す自社の名前。
 *
 * **既定の自社法人（own_companies.is_default）の名前**を出す。以前は
 * 「中越工具製作所」という固定の文字列で、ポータルを作ったときの仮置きがそのまま
 * 翻訳ファイルへ写されていた（どのデータからも来ていない）。名前は自社法人マスタ
 * （OC11）が持つので、ここで決め打ちしない。
 *
 * ポータルの DB ロールが読めるのは own_companies の名前の列だけ
 * （shared-db/sql/grants.sql）。読めないとき・行が無いときは空にする — フッターが
 * 空になるだけで、画面は落とさない。
 */
import "server-only";
import { cache } from "react";
import { prisma } from "./db";

export const portalCompanyName = cache(async (): Promise<string> => {
  try {
    const row = await prisma.ownCompany.findFirst({
      where: { isDefault: true, isActive: true },
      select: { name: true },
    });
    const name = row?.name as Record<string, string> | null | undefined;
    if (!name) return "";
    // ポータルの画面は日本語が既定（取引先ごとの言語は書類の側が持つ）。
    return name.ja || Object.values(name).find(Boolean) || "";
  } catch {
    return "";
  }
});
