import { colorSchemeScript } from "./color-scheme-core";

/**
 * Inline script for root layout — avoids React 19 client-component `<script>` warning.
 * Applies the last-known color scheme from localStorage before first paint
 * (印刷用の画面はライト固定 — lib/color-scheme-core.ts)。
 */
export const MANTINE_COLOR_SCHEME_SCRIPT = colorSchemeScript();
