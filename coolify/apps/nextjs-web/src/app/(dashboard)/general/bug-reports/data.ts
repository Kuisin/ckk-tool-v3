import "server-only";
import {
  type BugReportCategory,
  type BugReportLevel,
  isBugReportLevel,
  isValidBugReportKind,
} from "@/lib/bug-report-kind";
import { prisma } from "@/lib/db";

/**
 * 自分のバグ報告の送信記録（GB11）。
 *
 * 報告そのものは audit_logs の行（tableName "system"、recordId
 * "bug-report:<uuid>"）— 作成行（CREATE）と、Issue を作れたときの追記行
 * （UPDATE、afterData.githubIssue）の 2 種類。ここはその 2 つを突き合わせて
 * 「いつ・どのページで・何を送り、どの Issue になったか」だけを返す。
 *
 * **読み取り専用。** 状態・やり取り・クローズは GitHub の Issue が正で、
 * アプリに写しを持たない（持つと食い違う）。
 */

export interface MyBugReport {
  id: string;
  /** 受付日時（ISO） */
  sentAt: string;
  description: string;
  pageUrl: string;
  /** 種類・緊急度（この機能より前の報告は null） */
  category: BugReportCategory | null;
  subcategory: string | null;
  level: BugReportLevel | null;
  issue: { number: number; url: string } | null;
}

const MAX_ROWS = 200;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

export async function fetchMyBugReports(
  userId: string,
): Promise<MyBugReport[]> {
  const rows = await prisma.auditLog.findMany({
    where: {
      userId,
      tableName: "system",
      recordId: { startsWith: "bug-report:" },
    },
    orderBy: { id: "desc" },
    take: MAX_ROWS * 2,
    select: { action: true, recordId: true, afterData: true, createdAt: true },
  });

  const issues = new Map<string, { number: number; url: string }>();
  for (const r of rows) {
    if (r.action !== "UPDATE" || !r.recordId) continue;
    const gi = asRecord(asRecord(r.afterData).githubIssue);
    if (typeof gi.number === "number" && typeof gi.url === "string") {
      issues.set(r.recordId, { number: gi.number, url: gi.url });
    }
  }

  return rows
    .filter((r) => r.action === "CREATE" && r.recordId)
    .slice(0, MAX_ROWS)
    .map((r) => {
      const recordId = r.recordId ?? "";
      const report = asRecord(asRecord(r.afterData).bugReport);
      const diag = asRecord(report.diagnostics);
      return {
        id: recordId.slice("bug-report:".length),
        sentAt: r.createdAt.toISOString(),
        description:
          typeof report.description === "string" ? report.description : "",
        pageUrl: typeof diag.url === "string" ? diag.url : "",
        ...(isValidBugReportKind(report.category, report.subcategory)
          ? {
              category: report.category,
              subcategory:
                typeof report.subcategory === "string"
                  ? report.subcategory
                  : null,
            }
          : { category: null, subcategory: null }),
        level: isBugReportLevel(report.level) ? report.level : null,
        issue: issues.get(recordId) ?? null,
      };
    });
}
