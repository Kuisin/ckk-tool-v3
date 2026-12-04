#!/usr/bin/env node
// Coolify のデプロイを GitHub の Deployments に写す（Vercel の「Deployed to …」と同じ見え方）。
//
// dev / main への push 1 回ごとに .github/workflows/coolify-deploy-status.yml が呼ぶ。
// その commit を Coolify がデプロイしたアプリだけが GitHub に 1 件ずつ現れる —
// どのアプリが建つかは Coolify の watch_paths が決めるので、ここでは推測しない。
// Coolify を見張り、見つけたデプロイの状態（待ち → 進行中 → 成功 / 失敗）を
// そのまま GitHub の deployment status として送る。
//
//   GitHub の environment 名 = "<Coolify の環境> – <アプリ>"（例: "Production – nextjs-web"）
//   log_url                  = Coolify のデプロイ画面（deploy.ckk-tool.co.jp）
//   environment_url          = 公開ホスト名があるアプリだけ（APP_URLS）
//
// 何度流しても同じ結果になる（同じ Coolify デプロイには GitHub 側も 1 件だけ）。
// **失敗で push を赤くしない** — 見張りが落ちてもデプロイ自体には関係ないので、
// 設定不足や API の不調は注記を出して 0 で抜ける。
//
// 環境変数:
//   COOLIFY_API_URL    既定 http://192.168.50.15:8000/api/v1（ランナーから届く LAN の口）
//   COOLIFY_API_TOKEN  Coolify の **read** 権限のトークン（デプロイ権限は要らない）
//   GITHUB_TOKEN       deployments: write
//   GITHUB_REPOSITORY  owner/repo
//   DEPLOY_SHA         見張る commit
//   DEPLOY_BRANCH      dev | main
//   DRY_RUN=1          GitHub へは送らず、送る内容を表示するだけ
//   POLL_SEC / SETTLE_SEC / MIN_WAIT_SEC / TIMEOUT_MIN  見張りの間隔（下の既定値）

import { pathToFileURL } from "node:url";

const env = process.env;
const COOLIFY_API = (env.COOLIFY_API_URL || "http://192.168.50.15:8000/api/v1").replace(/\/$/, "");
const COOLIFY_UI = "https://deploy.ckk-tool.co.jp";
const REPO = env.GITHUB_REPOSITORY || "Kuisin/ckk-tool-v3";
const SHA = env.DEPLOY_SHA;
const BRANCH = env.DEPLOY_BRANCH;
const DRY_RUN = env.DRY_RUN === "1";
const POLL_MS = Number(env.POLL_SEC || 15) * 1000;
// 最後に新しいデプロイを見つけてからこれだけ何も増えなければ「出そろった」とみなす。
// Coolify はビルドを同時に数本しか回さないので、後ろのアプリは待ち行列から遅れて現れる。
const SETTLE_MS = Number(env.SETTLE_SEC || 120) * 1000;
// 1 件も現れない commit（docs だけ等）でも、webhook が届くまでこれだけは待つ。
const MIN_WAIT_MS = Number(env.MIN_WAIT_SEC || 180) * 1000;
const TIMEOUT_MS = Number(env.TIMEOUT_MIN || 60) * 60 * 1000;

// 公開ホスト名（Coolify の fqdn は使っていない — 入口は nginx-proxy / cloudflared が持つ）。
const APP_URLS = {
  "nextjs-web-dev": "https://app-dev.ckk-tool.co.jp",
  "nextjs-web-main": "https://app.ckk-tool.co.jp",
  "nextjs-kiosk-dev": "https://ckk-kiosk-dev.kai-lab.net",
  "nextjs-kiosk-main": "https://ckk-kiosk.kai-lab.net",
  "admintools-dev": "https://admin-dev.ckk-tool.co.jp",
  "admintools-main": "https://admin.ckk-tool.co.jp",
};

// ── 純粋な規則（試験は coolify-deploy-status.test.mjs）─────────────────────

/** Coolify のデプロイ状態 → GitHub の deployment status。 */
export function githubState(coolifyStatus) {
  switch (coolifyStatus) {
    case "queued":
      return "queued";
    case "in_progress":
      return "in_progress";
    case "finished":
      return "success";
    case "failed":
      return "failure";
    default:
      // cancelled-by-user ほか。デプロイは行われていない。
      return "error";
  }
}

export function isTerminal(coolifyStatus) {
  return !["queued", "in_progress"].includes(coolifyStatus);
}

const STATE_TEXT = {
  queued: "Coolify: 待ち行列",
  in_progress: "Coolify: ビルド・デプロイ中",
  success: "Coolify: デプロイ完了",
  failure: "Coolify: デプロイ失敗",
  error: "Coolify: 取り消し",
};

/** "nextjs-web-dev" + "production" → "Production – nextjs-web"。 */
export function environmentName(appName, coolifyEnvName) {
  const base = appName.replace(/-(dev|main)$/, "");
  const label = coolifyEnvName ? coolifyEnvName[0].toUpperCase() + coolifyEnvName.slice(1) : "Coolify";
  return `${label} – ${base}`;
}

/** このリポジトリ・このブランチから建つアプリだけ。 */
export function appsForBranch(apps, repo, branch) {
  const tail = `${repo}.git`.toLowerCase();
  return apps.filter((a) => {
    const r = String(a.git_repository || "").toLowerCase();
    return a.git_branch === branch && (r.endsWith(`:${tail}`) || r.endsWith(`/${tail}`) || r === repo.toLowerCase());
  });
}

/**
 * 見張りを終えてよいか。
 *   - 見つけたデプロイがすべて終わっていて
 *   - 最後に新しいものが現れてから SETTLE が過ぎ
 *   - 開始から MIN_WAIT が過ぎている
 */
export function done({ now, startedAt, lastNewAt, tracked }, opts = {}) {
  const settle = opts.settleMs ?? SETTLE_MS;
  const minWait = opts.minWaitMs ?? MIN_WAIT_MS;
  if (now - startedAt < minWait) return false;
  if (now - lastNewAt < settle) return false;
  return [...tracked.values()].every((t) => isTerminal(t.coolifyStatus));
}

// ── 入出力 ──────────────────────────────────────────────────────────────

async function coolify(path) {
  const res = await fetch(`${COOLIFY_API}${path}`, {
    headers: { Authorization: `Bearer ${env.COOLIFY_API_TOKEN}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Coolify ${path}: HTTP ${res.status}`);
  return res.json();
}

async function github(method, path, body) {
  if (DRY_RUN && method !== "GET") {
    console.log(`[dry-run] ${method} ${path} ${JSON.stringify(body)}`);
    return { id: `dry-${Math.random().toString(36).slice(2, 8)}` };
  }
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

/** 既に GitHub にある同じ commit のデプロイ（再実行で 2 件にしないため）。 */
async function existingDeployments() {
  const out = new Map();
  if (DRY_RUN && !env.GITHUB_TOKEN) return out;
  const list = await github("GET", `/deployments?sha=${SHA}&per_page=100`);
  for (const d of list) {
    const uuid = d.payload?.coolify_deployment_uuid;
    if (!uuid) continue;
    const statuses = await github("GET", `/deployments/${d.id}/statuses?per_page=1`);
    out.set(uuid, { id: d.id, ghState: statuses[0]?.state ?? null });
  }
  return out;
}

async function main() {
  if (!SHA || !BRANCH) {
    console.log("::notice::DEPLOY_SHA / DEPLOY_BRANCH が無い — 何もしない");
    return;
  }
  if (!env.COOLIFY_API_TOKEN) {
    console.log("::notice::COOLIFY_API_TOKEN が未設定 — デプロイ状態は送らない（README: coolify/platform）");
    return;
  }

  const apps = appsForBranch(await coolify("/applications"), REPO, BRANCH);
  const envNames = new Map();
  for (const p of await coolify("/projects")) {
    const detail = await coolify(`/projects/${p.uuid}`);
    for (const e of detail.environments ?? []) envNames.set(Number(e.id), e.name);
  }
  console.log(`${BRANCH} @ ${SHA.slice(0, 8)} — 見張るアプリ ${apps.length} 件: ${apps.map((a) => a.name).join(", ")}`);

  const known = await existingDeployments(); // coolify uuid → { id, ghState }
  const tracked = new Map(); // coolify uuid → { app, id, ghState, coolifyStatus }
  const startedAt = Date.now();
  let lastNewAt = startedAt;

  for (;;) {
    for (const app of apps) {
      let deps;
      try {
        deps = (await coolify(`/deployments/applications/${app.uuid}?take=10`)).deployments ?? [];
      } catch (e) {
        console.log(`::warning::${app.name}: ${e.message}`);
        continue;
      }
      // 古い順に送る — 同じ commit の再デプロイ（失敗 → やり直し）で、最後の結果が GitHub の「いま」になるように。
      const mine = deps.filter((x) => x.commit === SHA).sort((a, b) => Number(a.id) - Number(b.id));
      for (const d of mine) {
        let t = tracked.get(d.deployment_uuid);
        if (!t) {
          const prior = known.get(d.deployment_uuid);
          let id = prior?.id;
          if (!id) {
            const envName = envNames.get(Number(app.environment_id));
            const created = await github("POST", "/deployments", {
              ref: SHA,
              environment: environmentName(app.name, envName),
              description: `Coolify ${app.name}`,
              auto_merge: false,
              required_contexts: [],
              production_environment: envName === "production",
              transient_environment: false,
              payload: { coolify_deployment_uuid: d.deployment_uuid, coolify_app: app.name },
            });
            id = created.id;
            console.log(`+ ${app.name}: GitHub deployment ${id}`);
          }
          t = { app, id, ghState: prior?.ghState ?? null, coolifyStatus: d.status };
          tracked.set(d.deployment_uuid, t);
          lastNewAt = Date.now();
        }
        t.coolifyStatus = d.status;
        const state = githubState(d.status);
        if (state !== t.ghState) {
          const url = APP_URLS[app.name];
          await github("POST", `/deployments/${t.id}/statuses`, {
            state,
            description: STATE_TEXT[state],
            log_url: d.deployment_url ? `${COOLIFY_UI}${d.deployment_url}` : undefined,
            ...(state === "success" && url ? { environment_url: url } : {}),
            auto_inactive: true,
          });
          console.log(`  ${app.name}: ${t.ghState ?? "—"} → ${state}`);
          t.ghState = state;
        }
      }
    }

    const now = Date.now();
    if (done({ now, startedAt, lastNewAt, tracked })) break;
    if (now - startedAt > TIMEOUT_MS) {
      for (const t of tracked.values()) {
        if (isTerminal(t.coolifyStatus)) continue;
        await github("POST", `/deployments/${t.id}/statuses`, {
          state: "error",
          description: "見張りの時間切れ（Coolify 側で状態を確認）",
          auto_inactive: false,
        });
      }
      console.log("::warning::時間切れ — 終わっていないデプロイは error にした");
      break;
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }

  const lines = [...tracked.values()].map((t) => `${t.app.name}: ${t.ghState}`);
  console.log(lines.length ? `結果\n  ${lines.join("\n  ")}` : "この commit で Coolify がデプロイしたアプリは無い");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    // デプロイ自体とは無関係なので push を赤くしない。
    console.log(`::warning::デプロイ状態の送信に失敗: ${e.message}`);
  });
}
