// node --test tools/ci/coolify-deploy-status.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { appsForBranch, done, environmentName, githubState, isTerminal } from "./coolify-deploy-status.mjs";

test("Coolify の状態 → GitHub の状態", () => {
  assert.equal(githubState("queued"), "queued");
  assert.equal(githubState("in_progress"), "in_progress");
  assert.equal(githubState("finished"), "success");
  assert.equal(githubState("failed"), "failure");
  assert.equal(githubState("cancelled-by-user"), "error");
  assert.equal(isTerminal("in_progress"), false);
  assert.equal(isTerminal("cancelled-by-user"), true);
});

test("environment 名は Coolify の環境 + -dev/-main を外したアプリ名", () => {
  assert.equal(environmentName("nextjs-web-main", "production"), "Production – nextjs-web");
  assert.equal(environmentName("nextjs-web-dev", "development"), "Development – nextjs-web");
  assert.equal(environmentName("metabase", "common"), "Common – metabase");
  assert.equal(environmentName("x-dev", undefined), "Coolify – x");
});

test("このリポジトリ・このブランチのアプリだけ", () => {
  const apps = [
    { name: "a", git_branch: "dev", git_repository: "git@github.com:Kuisin/ckk-tool-v3.git" },
    { name: "b", git_branch: "main", git_repository: "git@github.com:Kuisin/ckk-tool-v3.git" },
    { name: "c", git_branch: "dev", git_repository: "git@github.com:Kuisin/other.git" },
    { name: "d", git_branch: "dev", git_repository: "Kuisin/ckk-tool-v3" },
    { name: "e", git_branch: "dev", git_repository: "git@github.com:Kuisin/xckk-tool-v3.git" },
  ];
  assert.deepEqual(appsForBranch(apps, "Kuisin/ckk-tool-v3", "dev").map((a) => a.name), ["a", "d"]);
});

test("終わりの判定: 最低待ち・静まり・全件終了がそろったときだけ", () => {
  const opts = { settleMs: 100, minWaitMs: 1000 };
  const fin = new Map([["x", { coolifyStatus: "finished" }]]);
  const run = new Map([["x", { coolifyStatus: "in_progress" }]]);
  assert.equal(done({ now: 500, startedAt: 0, lastNewAt: 0, tracked: fin }, opts), false); // 最低待ち前
  assert.equal(done({ now: 1050, startedAt: 0, lastNewAt: 1000, tracked: fin }, opts), false); // 静まる前
  assert.equal(done({ now: 2000, startedAt: 0, lastNewAt: 0, tracked: run }, opts), false); // 進行中
  assert.equal(done({ now: 2000, startedAt: 0, lastNewAt: 0, tracked: fin }, opts), true);
  assert.equal(done({ now: 2000, startedAt: 0, lastNewAt: 0, tracked: new Map() }, opts), true); // 何も建たない commit
});
