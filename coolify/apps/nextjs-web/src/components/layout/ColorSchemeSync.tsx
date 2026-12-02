"use client";

/**
 * ColorSchemeSync — 保存済みの配色を MantineProvider へ渡す（クライアント側）。
 *
 * 初回は ColorSchemeBootstrap のスクリプトが先に当てているので何も変わらない。
 * 効くのは表示設定を保存して `router.refresh()` で値が変わったとき — その
 * スクリプトはクライアント遷移では走らないため、ここで切り替える。
 * 印刷用の画面はライト固定なので触らない（providers.tsx が forceColorScheme）。
 */

import { useMantineColorScheme } from "@mantine/core";
import { useEffect } from "react";
import type { ColorSchemePref } from "@/lib/color-scheme-core";

export function ColorSchemeSync({ scheme }: { scheme: ColorSchemePref }) {
  const { setColorScheme } = useMantineColorScheme();
  // 保存値が変わったときだけ当てる（編集中のプレビューは上書きしない）。
  // 現在値と比べない — 比べる相手がプレビュー中の値だと、保存直後に
  // 「同じだから何もしない」になって片付けの巻き戻しが残る。
  // biome-ignore lint/correctness/useExhaustiveDependencies: setColorScheme は配色が変わるたびに作り直されるので依存に入れない
  useEffect(() => {
    setColorScheme(scheme);
  }, [scheme]);
  return null;
}
