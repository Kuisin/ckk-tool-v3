# GitHub Actions のセルフホストランナー（nextjs-web CI の重いジョブ用）。
#
# ベースは Playwright 公式イメージ — Chromium が要る OS のライブラリが入っていて、
# ジョブの `playwright install --with-deps chromium` が数秒で終わる。
# tools/docs-screenshots の @playwright/test と同じ版に揃えること（ずれても
# ジョブは自分の版のブラウザを取りに行くので動くが、毎回ダウンロードになる）。
FROM mcr.microsoft.com/playwright:v1.62.1-noble

# GitHub Actions runner の版。上げるときは https://github.com/actions/runner/releases
ARG RUNNER_VERSION=2.338.2

ENV DEBIAN_FRONTEND=noninteractive
# docker.io = このコンテナの中だけで動く Docker（DinD）。ジョブが立てる使い捨て
# DB はここに入り、ホストの Docker（本番のコンテナ）には一切触れない。
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git jq tar unzip zstd docker.io iptables \
      postgresql-client \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /actions-runner
RUN arch="$(dpkg --print-architecture)"; \
    case "$arch" in amd64) a=x64 ;; arm64) a=arm64 ;; *) echo "unsupported: $arch"; exit 1 ;; esac; \
    curl -fsSL -o runner.tgz \
      "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-${a}-${RUNNER_VERSION}.tar.gz" \
 && tar xzf runner.tgz && rm runner.tgz \
 && ./bin/installdependencies.sh \
 && rm -rf /var/lib/apt/lists/*

COPY entrypoint.sh job-started.sh /
RUN chmod +x /entrypoint.sh /job-started.sh

# ジョブの前に毎回走る片付け（ホストランナーは毎回まっさらだが、ここは使い回す）。
ENV ACTIONS_RUNNER_HOOK_JOB_STARTED=/job-started.sh

# コンテナの中は root で動かす（ジョブが apt と docker を使う）。隔離は
# コンテナの境界が担う — ホストの docker.sock は渡していない。
ENV RUNNER_ALLOW_RUNASROOT=1
ENTRYPOINT ["/entrypoint.sh"]
