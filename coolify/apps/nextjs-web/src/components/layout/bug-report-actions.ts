"use server";

/**
 * Server Actions — バグ報告（ヘッダーのバグ報告ボタン）。
 *
 * 報告 = audit_logs（tableName "system"、recordId "bug-report:<uuid>"）への
 * 1 行。afterData.note が操作履歴（ZL11 /settings/activity）の「変更内容」に
 * 表示され、afterData.bugReport に診断情報（ページ・環境・コンソールログ）を
 * 丸ごと保持する。専用テーブルは持たない（共有機能と同じ設計）。
 * 併せて system:ADMIN 保持者へ SYSTEM 通知を送る（ベル / プッシュ / メール）。
 *
 * 報告者（ユーザー名・メール・ロール・所属拠点）・受付時刻・実行環境・
 * コミットはサーバー側で埋める（クライアントの申告を信じない）。
 * GB11 で GitHub 連携（リポジトリ + トークン）が設定されていれば Issue にも
 * 写し（lib/bug-report-github.ts）、Issue の URL を同じ recordId の 2 行目の
 * 監査行として残す — audit_logs はアプリから追記しかできないため。利用者は
 * GB11 で自分の送信記録とその Issue を見る。アプリは Issue を作るだけで、
 * 書き換えない（状態とやり取りは GitHub が正）。
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { findUserIdsWithPermission } from "@ckk/authz-core";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { takeActionToken } from "@/lib/action-rate-limit";
import { currentAppEnv } from "@/lib/app-env";
import { appForPath } from "@/lib/app-list";
import type { BugReportDiagnostics, CapturedLog } from "@/lib/bug-report";
import { createBugReportIssue } from "@/lib/bug-report-github";
import {
  type BugReportReporter,
  buildBugReportIssue,
} from "@/lib/bug-report-issue-core";
import {
  type BugReportCategory,
  type BugReportLevel,
  bugReportLevelLabel,
  isBugReportLevel,
  isValidBugReportKind,
} from "@/lib/bug-report-kind";
import { prisma } from "@/lib/db";
import { appBaseUrl } from "@/lib/mailer";
import { notify } from "@/lib/notifications";
import { type ActionResult, actionError, actionOk } from "@/lib/server-action";

export interface BugReportSubmitInput {
  /** 障害の説明（必須） */
  description: string;
  /** 種類の大分類（lib/bug-report-kind.ts — GitHub の type: ラベル） */
  category: BugReportCategory;
  /** 種類の詳細（大分類「その他」だけ null） */
  subcategory: string | null;
  /** 緊急度（同 — severity: ラベル） */
  level: BugReportLevel;
  diagnostics: BugReportDiagnostics;
  /** コンソールログ（ユーザーが添付を外した場合は空配列） */
  logs: CapturedLog[];
}

const DESCRIPTION_MAX = 4000;
const LOGS_MAX = 200;
const LOG_MESSAGE_MAX = 1000;
const FIELD_MAX = 600;

let cachedBuildId: string | null = null;
async function buildId(): Promise<string> {
  if (cachedBuildId !== null) return cachedBuildId;
  try {
    cachedBuildId = (
      await readFile(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8")
    ).trim();
  } catch {
    cachedBuildId = "";
  }
  return cachedBuildId;
}

/** 報告者の詳細。引けなくても報告は止めない（id だけ残る）。 */
async function loadReporter(userId: string): Promise<BugReportReporter> {
  try {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        username: true,
        displayName: true,
        email: true,
        roleAssignments: {
          where: { isActive: true },
          select: { role: { select: { rolename: true } } },
        },
        userPlants: { select: { plant: { select: { code: true } } } },
      },
    });
    return {
      id: userId,
      username: u?.username ?? null,
      displayName: u?.displayName ?? null,
      email: u?.email ?? null,
      roles: (u?.roleAssignments ?? []).map((a) => a.role.rolename).sort(),
      plants: (u?.userPlants ?? []).map((p) => p.plant.code).sort(),
    };
  } catch (e) {
    console.error("submitBugReportAction: reporter lookup failed", e);
    return {
      id: userId,
      username: null,
      displayName: null,
      email: null,
      roles: [],
      plants: [],
    };
  }
}

function clip(value: unknown, max: number): string {
  const s = typeof value === "string" ? value : String(value ?? "");
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export async function submitBugReportAction(
  input: BugReportSubmitInput,
): Promise<ActionResult<{ id: string; issueUrl: string | null }>> {
  const tr = await getTranslations();
  const session = await auth();
  const su = session?.user as { id?: string; name?: string | null } | undefined;
  if (!su?.id) return actionError(tr("common.loginRequired"));

  // 管理者全員へ通知が飛ぶので連打を止める（監査 L4）。
  if (!takeActionToken(`bug-report:${su.id}`, 10, 10 * 60_000)) {
    return actionError(tr("common.tooManyRequests"));
  }
  const description = input.description?.trim() ?? "";
  if (!description)
    return actionError(tr("layout.bugReportModal.describeTheProblem"));
  if (description.length > DESCRIPTION_MAX) {
    return actionError(
      tr("layout.bugReportActions.descriptionTooLong", {
        max: DESCRIPTION_MAX,
      }),
    );
  }

  if (!isValidBugReportKind(input.category, input.subcategory)) {
    return actionError(
      input.category
        ? tr("layout.bugReportModal.selectSubcategory")
        : tr("layout.bugReportModal.selectCategory"),
    );
  }
  if (!isBugReportLevel(input.level)) {
    return actionError(tr("layout.bugReportModal.selectLevel"));
  }
  const { category, level } = input;
  const subcategory = input.subcategory ?? null;

  const d = input.diagnostics ?? ({} as BugReportDiagnostics);
  const diagnostics = {
    url: clip(d.url, FIELD_MAX),
    title: clip(d.title, FIELD_MAX),
    referrer: clip(d.referrer, FIELD_MAX),
    userAgent: clip(d.userAgent, FIELD_MAX),
    language: clip(d.language, 40),
    timezone: clip(d.timezone, 60),
    viewport: clip(d.viewport, 20),
    screen: clip(d.screen, 20),
    devicePixelRatio: Number(d.devicePixelRatio) || 0,
    online: Boolean(d.online),
    appVersion: clip(d.appVersion, 40),
    reportedAt: clip(d.reportedAt, 40),
  };
  const logs = (Array.isArray(input.logs) ? input.logs : [])
    .slice(-LOGS_MAX)
    .map((l) => ({
      level: clip(l.level, 24),
      at: clip(l.at, 32),
      message: clip(l.message, LOG_MESSAGE_MAX),
    }));

  // どのアプリでの報告か — URL から**サーバーが**決める（GitHub の app: ラベル）
  let appEntry: ReturnType<typeof appForPath> = null;
  try {
    appEntry = appForPath(new URL(diagnostics.url).pathname);
  } catch {
    appEntry = null;
  }
  const app = appEntry
    ? {
        key: appEntry.key,
        operationCode: appEntry.operationCode,
        label: appEntry.label,
      }
    : null;

  const id = crypto.randomUUID();
  const excerpt = clip(description.replace(/\s+/g, " "), 120);
  const receivedAt = new Date().toISOString();
  const recordId = `bug-report:${id}`;
  const [reporter, build] = await Promise.all([loadReporter(su.id), buildId()]);
  const environment = {
    appEnv: currentAppEnv(),
    buildId: build,
    commit: clip(process.env.SOURCE_COMMIT ?? "", 64),
  };

  let auditId: string;
  try {
    const row = await prisma.auditLog.create({
      select: { id: true },
      data: {
        userId: su.id,
        action: "CREATE",
        tableName: "system",
        recordId,
        // recordAudit() を経由しない唯一の直書き（失敗時にこの action 自体を
        // 失敗させたいため）。record_key は自明（この文字列自体が一意で
        // 不変）なので、resolveAuditRecordKey を呼ばずここで直接埋める。
        recordKey: recordId,
        afterData: {
          note: tr("layout.bugReportActions.auditNote", { excerpt }),
          bugReport: {
            description,
            category,
            subcategory,
            level,
            app,
            receivedAt,
            reporter: { ...reporter },
            environment,
            diagnostics,
            logs,
          },
        },
      },
    });
    auditId = String(row.id);
  } catch (e) {
    console.error("submitBugReportAction: audit write failed", e);
    return actionError(tr("layout.bugReportActions.saveFailed"));
  }

  // GitHub Issue の写し（設定が無い / 失敗しても報告は成立している）
  const auditUrl = `${appBaseUrl()}/settings/activity/${auditId}`;
  const issue = await createBugReportIssue(
    buildBugReportIssue({
      id,
      description,
      receivedAt,
      clientReportedAt: diagnostics.reportedAt,
      reporter,
      appEnv: environment.appEnv,
      buildId: environment.buildId,
      commit: environment.commit,
      diagnostics,
      logs,
      auditUrl,
      category,
      subcategory,
      level,
      app,
    }),
  );
  if (issue) {
    try {
      await prisma.auditLog.create({
        select: { id: true },
        data: {
          userId: su.id,
          action: "UPDATE",
          tableName: "system",
          recordId,
          recordKey: recordId,
          afterData: {
            note: tr("layout.bugReportActions.issueNote", {
              number: issue.number,
            }),
            githubIssue: { number: issue.number, url: issue.url },
          },
        },
      });
    } catch (e) {
      console.error("submitBugReportAction: issue link audit failed", e);
    }
  }

  // system:ADMIN 保持者へ通知（失敗しても報告自体は成立）
  try {
    const admins = await findUserIdsWithPermission(prisma, "system", "ADMIN");
    const recipients = admins.filter((u) => u !== su.id);
    if (recipients.length > 0) {
      await notify({
        userIds: recipients,
        type: "SYSTEM",
        title: tr("layout.bugReportActions.notificationTitle", {
          name: su.name ?? tr("common.user"),
        }),
        message: `[${bugReportLevelLabel(tr, level)}] ${issue ? `#${issue.number} ` : ""}${excerpt}`,
        linkPath: "/settings/activity",
      });
    }
  } catch (e) {
    console.error("submitBugReportAction: notify failed", e);
  }

  return actionOk({ id, issueUrl: issue?.url ?? null });
}
