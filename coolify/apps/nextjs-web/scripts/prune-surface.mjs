#!/usr/bin/env node
/**
 * prune-surface.mjs — ビルドの前に、その「面」に要らないルートをソースから外す。
 *
 * 社内アプリ（app.ckk-tool.co.jp — LAN / VPN だけ）と社外向けポータル
 * （app-ex.ckk-tool.co.jp — インターネットに出る）は**同じソースから別々の
 * イメージを作る**。分け方は実行時の旗ではなく、**ビルドに入れるルートそのもの**:
 *
 *   internal  `app/(portal)` を外す。社内アプリは /portal を持たない。
 *   portal    `app/` を許可リストだけにする（ポータル・ルートレイアウト・
 *             ヘルスチェック）。proxy は Auth.js を持たない専用のものへ差し替え、
 *             instrumentation（締日・通知・Webhook・取込のタイマー）は外す。
 *
 * 旗で閉じる作り（同じイメージに全部入れて env で出し分ける）にしないのは、
 * 社外に出るイメージへ社内の画面と Server Action を**そもそも入れない**ため。
 * Server Action はどのパスへの POST からでも ID で呼べるので、入っていれば
 * 「そのページを出していない」は守りにならない。入っていなければ env を
 * 間違えても社内の画面は出ようがない。DB 側は別のロール（portal）で二重に閉じる。
 *
 * ソースを 1 本に保つ理由: ポータルは書類・フォーム・表示の部品を社内アプリと
 * 共有していて（依存の閉包で 140 ファイル超）、別アプリへ写すとその全部が
 * 双子ファイルになる。
 *
 * 使い方:
 *   node scripts/prune-surface.mjs portal            … 外す（Docker のビルド用。戻せない）
 *   node scripts/prune-surface.mjs portal --stash D  … 外したものを D へ退避する
 *   node scripts/prune-surface.mjs --restore D       … 退避から元へ戻す
 * 手元・CI で社外向けのビルドを試すときは必ず --stash / --restore を使う
 * （tools/ci/local-check.sh の portal 段）。
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "src/app");

/** portal の面に残す `src/app` 直下の名前。ここに無いものは全部外す。 */
export const PORTAL_APP_KEEP = [
  "(portal)",
  "layout.tsx",
  "providers.tsx",
  "theme.ts",
  "globals.css",
  "not-found.tsx",
  "icon.svg",
  "api", // 中は PORTAL_API_KEEP だけ
];
/** portal の面に残す `src/app/api` 直下の名前（Coolify のヘルスチェック）。 */
export const PORTAL_API_KEEP = ["health"];

/** 面ごとに外すパス（ROOT からの相対）。 */
export function pathsToPrune(surface) {
  if (surface === "internal") return ["src/app/(portal)"];
  if (surface === "portal") {
    const out = [];
    for (const name of readdirSync(APP)) {
      if (!PORTAL_APP_KEEP.includes(name)) out.push(`src/app/${name}`);
    }
    for (const name of readdirSync(join(APP, "api"))) {
      if (!PORTAL_API_KEEP.includes(name)) out.push(`src/app/api/${name}`);
    }
    out.push("src/instrumentation.ts");
    return out;
  }
  throw new Error(`unknown surface: ${surface}（internal | portal）`);
}

const MANIFEST = "manifest.json";

function prune(surface, stashDir) {
  const paths = pathsToPrune(surface).filter((p) => existsSync(join(ROOT, p)));
  const manifest = { surface, moved: [], replaced: [] };
  if (stashDir) {
    if (existsSync(join(stashDir, MANIFEST))) {
      throw new Error(
        `${stashDir} に前回の退避が残っている — 先に --restore で戻すこと`,
      );
    }
    mkdirSync(stashDir, { recursive: true });
  }
  const save = () =>
    writeFileSync(join(stashDir, MANIFEST), JSON.stringify(manifest, null, 2));
  paths.forEach((p, i) => {
    const from = join(ROOT, p);
    if (stashDir) {
      // 同じファイルシステム上の rename（速い）。退避先は必ずアプリの中に置く —
      // 別のボリュームへは rename できない。1 件ごとに控えを書くので、途中で
      // 止まっても --restore で戻せる。
      renameSync(from, join(stashDir, String(i)));
      manifest.moved.push({ path: p, slot: String(i) });
      save();
    } else {
      rmSync(from, { recursive: true, force: true });
    }
  });
  if (surface === "portal") {
    // proxy を Auth.js を持たない専用のものへ（src/proxy.portal.ts）。
    const proxy = join(ROOT, "src/proxy.ts");
    if (stashDir) {
      cpSync(proxy, join(stashDir, "proxy.ts"));
      manifest.replaced.push({ path: "src/proxy.ts", slot: "proxy.ts" });
      save();
    }
    writeFileSync(proxy, readFileSync(join(ROOT, "src/proxy.portal.ts")));
  }
  console.log(`[prune-surface] ${surface}: ${paths.length} 件を外した`);
}

function restore(stashDir) {
  const file = join(stashDir, MANIFEST);
  if (!existsSync(file)) {
    console.log(`[prune-surface] 戻すものが無い（${stashDir}）`);
    return;
  }
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  for (const { path, slot } of manifest.moved) {
    const to = join(ROOT, path);
    if (existsSync(to)) rmSync(to, { recursive: true, force: true });
    mkdirSync(dirname(to), { recursive: true });
    renameSync(join(stashDir, slot), to);
  }
  for (const { path, slot } of manifest.replaced) {
    writeFileSync(join(ROOT, path), readFileSync(join(stashDir, slot)));
  }
  rmSync(stashDir, { recursive: true, force: true });
  console.log(`[prune-surface] ${manifest.moved.length} 件を戻した`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const restoreDir = flag("--restore");
  if (restoreDir) {
    restore(resolve(restoreDir));
  } else {
    const surface = args[0];
    const stash = flag("--stash");
    prune(surface, stash ? resolve(stash) : undefined);
  }
}
