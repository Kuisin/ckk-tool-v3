/**
 * app-list.ts — キオスクランチャーのアプリ登録簿。
 *
 * nextjs-web の app-list.ts と同じエントリ形。ラベルは 3 言語（ja/en/zh）を
 * 出す必要があるので、文字列ではなく辞書キー（`labelKey`）で持ち、
 * サーバーページ側で `m.apps[labelKey]` に解決してからクライアントへ渡す。
 * requiredPermission は app.permissions のコード（READ を持てば表示）。
 */

import type { Icon } from "@tabler/icons-react";
import {
  IconClipboardList,
  IconMapPin,
  IconQrcode,
  IconSettings2,
} from "@tabler/icons-react";
import type { KioskMessages } from "./i18n";

export type KioskAppEntry = {
  key: string;
  /** i18n 辞書 `apps` 名前空間のキー。 */
  labelKey: keyof KioskMessages["apps"];
  /**
   * 操作コード（_specs/operation-code.md）。共有端末のアプリはファミリー `KT`
   * （K = 共有端末 / T = 端末上のアプリ）で、Web と同じ形 — マニュアルや会話で
   * 画面を指す名前として使う。共有端末にコードで飛ぶ機能は無い。
   */
  operationCode: string;
  href: string;
  icon: Icon;
  requiredPermission: string;
};

export const KIOSK_APPS: KioskAppEntry[] = [
  {
    key: "step-execution",
    operationCode: "KT11",
    labelKey: "stepExecution",
    href: "/steps",
    icon: IconSettings2,
    requiredPermission: "work_order",
  },
  {
    key: "wo-scan",
    operationCode: "KS11",
    labelKey: "woScan",
    href: "/wo-scan",
    icon: IconQrcode,
    requiredPermission: "work_order",
  },
  {
    // 指示書一覧 — QR が手元に無いとき、動いている指示書（承認済み / 進行中・
    // 端末の拠点）から選んで /wo-scan/[woNumber] へ入る。
    key: "wo-list",
    operationCode: "KW11",
    labelKey: "woList",
    href: "/wo-list",
    icon: IconClipboardList,
    requiredPermission: "work_order",
  },
  {
    key: "work-location",
    operationCode: "KL11",
    labelKey: "workLocation",
    href: "/work-location",
    icon: IconMapPin,
    requiredPermission: "work_order",
  },
];

/** ユーザーの permission_code 集合（authz.readableCodes）で表示フィルタ。 */
export function visibleApps(codes: Set<string>): KioskAppEntry[] {
  if (codes.has("*")) return KIOSK_APPS;
  return KIOSK_APPS.filter((app) => codes.has(app.requiredPermission));
}
