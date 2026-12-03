#!/usr/bin/env bash
# gh-runner の起動: (1) 中の Docker を立てる → (2) 未登録なら登録 → (3) ランナーを回す。
#
# 登録情報（.runner / .credentials*）は /state（ホストの bind mount）に置く。
# 登録トークンは 1 時間で切れる使い捨てなので、**初回の登録にしか使わない** —
# 2 回目以降の起動は /state の資格情報で GitHub へつながる。
set -euo pipefail

STATE=/state
RUNNER=/actions-runner
: "${RUNNER_REPO_URL:?RUNNER_REPO_URL が未設定（例: https://github.com/Kuisin/ckk-tool-v3）}"
RUNNER_NAME="${RUNNER_NAME:-ckk-ci-dev-1}"
RUNNER_LABELS="${RUNNER_LABELS:-ckk-ci-dev}"

# ── (1) 中の Docker ─────────────────────────────────────────────────────────
rm -f /var/run/docker.pid
dockerd > /var/log/dockerd.log 2>&1 &
for i in $(seq 1 60); do
  docker info > /dev/null 2>&1 && break
  [ "$i" = 60 ] && { echo "dockerd が起動しない:"; tail -30 /var/log/dockerd.log; exit 1; }
  sleep 1
done
# 前の実行が残した使い捨てコンテナ・網を片付ける（イメージは残す = 次が速い）。
docker ps -aq | xargs -r docker rm -f > /dev/null 2>&1 || true
docker network prune -f > /dev/null 2>&1 || true

# ── (2) 登録 ────────────────────────────────────────────────────────────────
cd "$RUNNER"
mkdir -p "$STATE"
for f in .runner .credentials .credentials_rsaparams; do
  [ -f "$STATE/$f" ] && cp "$STATE/$f" "$RUNNER/$f"
done

if [ ! -f .runner ]; then
  : "${RUNNER_TOKEN:?未登録なのに RUNNER_TOKEN が無い。README の「登録」を参照}"
  ./config.sh --unattended --replace \
    --url "$RUNNER_REPO_URL" --token "$RUNNER_TOKEN" \
    --name "$RUNNER_NAME" --labels "$RUNNER_LABELS" --work _work
  for f in .runner .credentials .credentials_rsaparams; do
    cp "$RUNNER/$f" "$STATE/$f"
  done
  chmod 600 "$STATE"/.credentials*
fi

# ── (3) 実行 ────────────────────────────────────────────────────────────────
# ランナーは自分で版を上げて exit することがある。そのときは restart で戻る。
exec ./run.sh
