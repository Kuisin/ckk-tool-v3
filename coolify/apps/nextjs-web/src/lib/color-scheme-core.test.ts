import { describe, expect, it } from "vitest";
import {
  COLOR_SCHEME_STORAGE_KEY,
  colorSchemeScript,
  isPrintPath,
  normalizeColorScheme,
} from "./color-scheme-core";

describe("normalizeColorScheme", () => {
  it("keeps the three known values", () => {
    expect(normalizeColorScheme("light")).toBe("light");
    expect(normalizeColorScheme("dark")).toBe("dark");
    expect(normalizeColorScheme("auto")).toBe("auto");
  });
  it("falls back to light for anything else", () => {
    expect(normalizeColorScheme(null)).toBe("light");
    expect(normalizeColorScheme(undefined)).toBe("light");
    expect(normalizeColorScheme("system")).toBe("light");
  });
});

describe("isPrintPath", () => {
  it("matches the (print) routes", () => {
    expect(isPrintPath("/production/work-orders/print")).toBe(true);
    expect(isPrintPath("/settings/kiosk-cards/print/")).toBe(true);
  });
  it("does not match ordinary screens", () => {
    expect(isPrintPath("/production/work-orders")).toBe(false);
    expect(isPrintPath("/print-settings")).toBe(false);
    expect(isPrintPath(null)).toBe(false);
  });
});

/** スクリプトを擬似ブラウザで走らせ、立った属性と localStorage を返す。 */
function run(
  script: string,
  opts: { stored?: string | null; pathname?: string; osDark?: boolean },
) {
  const store = new Map<string, string>();
  if (opts.stored != null) store.set(COLOR_SCHEME_STORAGE_KEY, opts.stored);
  let attr: string | null = null;
  const window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
    location: { pathname: opts.pathname ?? "/" },
    matchMedia: () => ({ matches: opts.osDark ?? false }),
  };
  const document = {
    documentElement: {
      setAttribute: (_: string, v: string) => {
        attr = v;
      },
    },
  };
  new Function("window", "document", script)(window, document);
  return { attr, stored: store.get(COLOR_SCHEME_STORAGE_KEY) ?? null };
}

describe("colorSchemeScript", () => {
  it("without a preference, applies the stored value (default light)", () => {
    expect(run(colorSchemeScript(), {}).attr).toBe("light");
    expect(run(colorSchemeScript(), { stored: "dark" }).attr).toBe("dark");
  });
  it("auto follows the OS setting", () => {
    expect(
      run(colorSchemeScript(), { stored: "auto", osDark: true }).attr,
    ).toBe("dark");
    expect(
      run(colorSchemeScript(), { stored: "auto", osDark: false }).attr,
    ).toBe("light");
  });
  it("with a preference, writes it to storage before applying", () => {
    const r = run(colorSchemeScript("dark"), { stored: "light" });
    expect(r).toEqual({ attr: "dark", stored: "dark" });
  });
  it("print pages are always light", () => {
    expect(
      run(colorSchemeScript("dark"), {
        pathname: "/production/work-orders/print",
      }).attr,
    ).toBe("light");
  });
});
