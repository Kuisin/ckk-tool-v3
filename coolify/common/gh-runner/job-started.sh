#!/usr/bin/env bash
# ジョブ開始前の片付け（ACTIONS_RUNNER_HOOK_JOB_STARTED）。
#
# GitHub のホストランナーはジョブごとに新しい VM だが、このランナーは同じ
# コンテナを使い回す。前のジョブが落ちた・打ち切られたときに残る物を、次の
# ジョブが踏まないようにここで消す。**失敗させない**（片付けの失敗でジョブを
# 落とさない）。
set +e

# 前のジョブの使い捨てコンテナ（DB・サービスコンテナ）と網。イメージは残す。
docker ps -aq | xargs -r docker rm -f > /dev/null 2>&1
docker network prune -f > /dev/null 2>&1

# migrate-with-data が base を展開する場所と、その worktree の登録。
rm -rf /tmp/base /tmp/page-load-report.json
for g in /actions-runner/_work/*/*/.git; do
  [ -d "$g" ] && git -C "$(dirname "$g")" worktree prune > /dev/null 2>&1
done

# 落ちたジョブが残したアプリ（next start / tsx）。
pkill -f "next start" > /dev/null 2>&1
pkill -f "next-server" > /dev/null 2>&1
exit 0
