/**
 * operation-codes.test.ts — 操作コードの規則を守る（_specs/operation-code.md）。
 *
 * コードは `app-list.ts` にしか書かない（`operation-codes.ts` はそこから組み立てる）
 * ので、「2 つのレジストリの食い違い」はもう起きない。ここで守るのは規則のほう:
 * 形式・重複なし・1 文字目とカテゴリの一致・ランチャーの並び = コード順・
 * 親子の関係。どれも型では守れない。
 */
import { describe, expect, it } from "vitest";
import {
  type AppCategory,
  appList,
  appTabs,
  CATEGORY_CODE,
  CATEGORY_COLORS,
  CATEGORY_ORDER,
  getAppsByCategory,
  isAppCategory,
  launcherApps,
} from "./app-list";
import {
  OPERATION_CODE_PATTERN,
  OPERATION_CODES,
  resolveOperationCode,
  toDetailOperationCode,
  toListOperationCode,
  toNewOperationCode,
} from "./operation-codes";

/** 旧方式（英字 2 + モード + 連番）の接頭辞。新しいコードと紛れないよう使わない。 */
const OLD_PREFIXES = [
  "CM",
  "SA",
  "PU",
  "PD",
  "ST",
  "SH",
  "BL",
  "MS",
  "DC",
  "SY",
];

describe("operation code registry", () => {
  it("すべてのコードが 英字 2 + 数字 2 に一致する", () => {
    for (const entry of OPERATION_CODES) {
      expect(
        OPERATION_CODE_PATTERN.test(entry.code),
        `${entry.code} (${entry.label})`,
      ).toBe(true);
    }
  });

  it("コードが重複していない", () => {
    const seen = new Map<string, string>();
    for (const entry of OPERATION_CODES) {
      const previous = seen.get(entry.code);
      expect(
        previous,
        `${entry.code} が重複: ${previous} と ${entry.label}`,
      ).toBeUndefined();
      seen.set(entry.code, entry.label);
    }
  });

  it("旧方式の接頭辞を使っていない", () => {
    const clashes = OPERATION_CODES.filter((e) =>
      OLD_PREFIXES.includes(e.code.slice(0, 2)),
    ).map((e) => e.code);
    expect(clashes).toEqual([]);
  });

  it("カテゴリはアプリカテゴリか共通のいずれか", () => {
    for (const entry of OPERATION_CODES) {
      const ok = entry.category === "共通" || isAppCategory(entry.category);
      expect(ok, `${entry.code} の category=${entry.category}`).toBe(true);
    }
  });

  it("同じアプリの別画面へ読み替えられる", () => {
    expect(toNewOperationCode("SQ11")).toBe("SQ12");
    expect(toDetailOperationCode("SQ12")).toBe("SQ13");
    expect(toListOperationCode("SQ13")).toBe("SQ11");
    // 注文明細は新規を持たない
    expect(toNewOperationCode("SO21")).toBeNull();
  });
});

describe("app-list の操作コード", () => {
  it("1 文字目がカテゴリの文字と一致する", () => {
    const wrong = appList
      .filter((app) => app.operationCode[0] !== CATEGORY_CODE[app.category])
      .map((app) => `${app.operationCode} ${app.key} (${app.category})`);
    expect(wrong).toEqual([]);
  });

  it("ランチャーに並ぶアプリは一覧コード（末尾 1）を持つ", () => {
    const wrong = launcherApps
      .filter((app) => !app.operationCode.endsWith("1"))
      .map((app) => `${app.operationCode} ${app.key}`);
    expect(wrong).toEqual([]);
  });

  it("親を持つ行は、親と同じ 3 文字で始まり、末尾が 1 でも 3 でもない", () => {
    for (const app of appList) {
      if (!app.parent) continue;
      const parent = appList.find((a) => a.key === app.parent);
      expect(parent, `${app.key} の親 ${app.parent}`).toBeDefined();
      if (!parent) continue;
      expect(parent.parent, `${app.key} の親は親を持たない`).toBeUndefined();
      expect(parent.category).toBe(app.category);
      expect(app.operationCode.slice(0, 3)).toBe(
        parent.operationCode.slice(0, 3),
      );
      expect(["1", "3"]).not.toContain(app.operationCode[3]);
    }
  });

  it("appList はカテゴリ順で、ファミリーがまとまり、その中はコード順", () => {
    // カテゴリの中でファミリーをどの順に並べるかは業務の流れで決める
    // （SP 価格 → SQ 見積 → SO 注文）。守るのは「まとまっていること」。
    const ranks = appList.map((a) => CATEGORY_ORDER.indexOf(a.category));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));

    const closed = new Set<string>();
    let previous = "";
    for (const app of appList) {
      const family = app.operationCode.slice(0, 2);
      if (family !== previous.slice(0, 2)) {
        expect(closed.has(family), `${family} が離れて 2 回出てくる`).toBe(
          false,
        );
        if (previous) closed.add(previous.slice(0, 2));
      } else {
        expect(
          app.operationCode > previous,
          `${previous} の後ろに ${app.operationCode}`,
        ).toBe(true);
      }
      previous = app.operationCode;
    }
  });

  // アプリ番号（3 文字目）は画面番号と同じく**意味を持つ**（_specs/operation-code.md）:
  //   1 主たる書類・マスタ / 2 従・派生 / 3 作業キュー（未処理）/ 4 設定・部品マスタ
  // 以前は「ファミリーの中で 1 から詰めて振る」だったので、同じ 2 が明細にも
  // キューにも設定にも使われ、番号から何の画面かが読めなかった。
  it("アプリ番号は 1〜4 で、どのファミリーにも 1（主）がある", () => {
    const byFamily = new Map<string, Set<number>>();
    for (const app of launcherApps) {
      const family = app.operationCode.slice(0, 2);
      const n = Number(app.operationCode[2]);
      expect([1, 2, 3, 4], app.operationCode).toContain(n);
      const set = byFamily.get(family) ?? new Set<number>();
      set.add(n);
      byFamily.set(family, set);
    }
    for (const [family, numbers] of byFamily) {
      expect(numbers.has(1), `ファミリー ${family} に主（1）が無い`).toBe(true);
    }
  });

  it("作業キューは 3、設定・部品マスタは 4", () => {
    const code = (key: string) =>
      launcherApps.find((a) => a.key === key)?.operationCode ?? "";
    for (const key of ["pending-work-orders", "pending-shipments"]) {
      expect(code(key)[2], key).toBe("3");
    }
    for (const key of [
      "movement-types",
      "product-items",
      "master-material-numbering",
    ]) {
      expect(code(key)[2], key).toBe("4");
    }
    // 逆向き: 3 と 4 はその役割のアプリにしか使わない。
    const queues = launcherApps.filter((a) => a.operationCode[2] === "3");
    expect(queues.map((a) => a.key).sort()).toEqual([
      "pending-shipments",
      "pending-work-orders",
    ]);
  });

  it("appList の operationCode と href はレジストリから引ける", () => {
    for (const app of appList) {
      const entry = resolveOperationCode(app.operationCode);
      expect(entry?.href, app.operationCode).toBe(app.href);
      expect(entry?.category, app.operationCode).toBe(app.category);
    }
  });

  it("タブを持つアプリは親が先頭に来る", () => {
    expect(appTabs("login-history").map((t) => t.key)).toEqual([
      "activity-log",
      "login-history",
    ]);
    // 新規画面として開く子（手動入出庫）はタブにならない
    expect(appTabs("inventory-movements")).toEqual([]);
    expect(appTabs("quotes")).toEqual([]);
  });
});

describe("category maps", () => {
  it("カテゴリの並び・色・文字が同じ集合を持つ", () => {
    const declared = (Object.keys(CATEGORY_COLORS) as AppCategory[]).sort();
    expect([...CATEGORY_ORDER].sort()).toEqual(declared);
    expect((Object.keys(CATEGORY_CODE) as AppCategory[]).sort()).toEqual(
      declared,
    );
    const letters = Object.values(CATEGORY_CODE);
    expect(new Set(letters).size).toBe(letters.length);
  });

  it("ランチャーのアプリがすべていずれかのカテゴリセクションに現れる", () => {
    const grouped = getAppsByCategory().flatMap((section) => section.apps);
    expect(grouped.length).toBe(launcherApps.length);
  });

  it("アプリのキーが重複していない", () => {
    const keys = appList.map((app) => app.key);
    expect(new Set(keys).size, `重複キー: ${keys}`).toBe(keys.length);
  });
});
