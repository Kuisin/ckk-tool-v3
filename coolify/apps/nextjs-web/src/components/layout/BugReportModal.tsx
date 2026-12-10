"use client";

/**
 * BugReportModal — ヘッダーのバグ報告ボタンから開くモーダル。
 *
 * ユーザーが入力するのは問題の説明のみ。ページ URL・ブラウザ環境・
 * 直近のコンソールログ（lib/bug-report.ts のリングバッファ）は自動添付し、
 * 送信内容としてモーダル内に明示する。保存先は audit_logs（操作履歴 ZL11 で
 * 閲覧）+ system:ADMIN への SYSTEM 通知。
 */

import {
  Alert,
  Anchor,
  Code,
  Modal,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconBug, IconInfoCircle } from "@tabler/icons-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { CancelButton, PrimaryButton } from "@/components/ui/buttons";
import {
  capturedLogs,
  collectDiagnostics,
  currentPageUrl,
} from "@/lib/bug-report";
import {
  BUG_REPORT_CATEGORIES,
  BUG_REPORT_LEVELS,
  type BugReportCategory,
  type BugReportLevel,
  bugReportCategoryHint,
  bugReportCategoryLabel,
  bugReportLevelHint,
  bugReportLevelLabel,
  bugReportSubcategories,
  bugReportSubcategoryLabel,
  DEFAULT_BUG_REPORT_LEVEL,
} from "@/lib/bug-report-kind";
import { submitBugReportAction } from "./bug-report-actions";

export function BugReportModal({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const tr = useTranslations();
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<BugReportCategory | null>(null);
  const [subcategory, setSubcategory] = useState<string | null>(null);
  const subs = category ? bugReportSubcategories(category) : [];
  const [level, setLevel] = useState<BugReportLevel>(DEFAULT_BUG_REPORT_LEVEL);
  const [includeLogs, setIncludeLogs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // ★ URL と件数は**開いた瞬間に state へ写す**。描画中に window.location を
  //   直接読むと、React Compiler（reactCompiler: true）がその値を props/state に
  //   依存しない定数としてメモ化し、ヘッダー（レイアウトで常駐）が最初に
  //   描画したページの URL を出し続けていた。送る値は送信時に
  //   collectDiagnostics() が改めて読むので、これは表示のためだけ。
  const [snapshot, setSnapshot] = useState({ url: "", logCount: 0 });
  useEffect(() => {
    if (!opened) return;
    setSnapshot({ url: currentPageUrl(), logCount: capturedLogs().length });
  }, [opened]);
  const currentUrl = snapshot.url;
  const logCount = snapshot.logCount;

  const reset = () => {
    setDescription("");
    setCategory(null);
    setSubcategory(null);
    setLevel(DEFAULT_BUG_REPORT_LEVEL);
    setIncludeLogs(true);
    setError(null);
  };

  const submit = () => {
    setError(null);
    if (!category) {
      setError(tr("layout.bugReportModal.selectCategory"));
      return;
    }
    if (subs.length > 0 && !subcategory) {
      setError(tr("layout.bugReportModal.selectSubcategory"));
      return;
    }
    if (!description.trim()) {
      setError(tr("layout.bugReportModal.describeTheProblem"));
      return;
    }
    startTransition(async () => {
      const res = await submitBugReportAction({
        description,
        category,
        subcategory: subs.length > 0 ? subcategory : null,
        level,
        diagnostics: collectDiagnostics(),
        logs: includeLogs ? capturedLogs() : [],
      });
      if (res.ok) {
        notifications.show({
          title: tr("layout.bugReportModal.reported"),
          message: res.data.issueUrl
            ? tr("layout.bugReportModal.sentWithIssue")
            : tr("layout.bugReportModal.theBugReportWasSentThank"),
          color: "green",
        });
        reset();
        onClose();
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <Modal
      onClose={onClose}
      opened={opened}
      title={tr("common.reportABug")}
      withinPortal
    >
      <Stack gap="sm">
        <div>
          <Text c="dimmed" mb={4} size="xs">
            {tr("layout.bugReportModal.targetPageAttachedAutomatically")}
          </Text>
          <Code block>{currentUrl}</Code>
        </div>

        {error && (
          <Alert color="red" icon={<IconInfoCircle size={16} />}>
            {error}
          </Alert>
        )}

        {/* 種類は 2 段: 困りごとの場面（大分類）→ くわしく（詳細）。
            大分類には例を添え、技術に詳しくない人でも場面から辿れるようにする。 */}
        <Select
          allowDeselect={false}
          data={BUG_REPORT_CATEGORIES.map((c) => ({
            value: c,
            label: bugReportCategoryLabel(tr, c),
          }))}
          description={
            category ? bugReportCategoryHint(tr, category) : undefined
          }
          label={tr("layout.bugReportModal.category")}
          onChange={(v) => {
            setCategory(v as BugReportCategory | null);
            setSubcategory(null);
          }}
          placeholder={tr("layout.bugReportModal.selectCategory")}
          renderOption={({ option }) => (
            <Stack gap={0}>
              <Text size="sm">{option.label}</Text>
              <Text c="dimmed" size="xs">
                {bugReportCategoryHint(tr, option.value as BugReportCategory)}
              </Text>
            </Stack>
          )}
          value={category}
          withAsterisk
        />
        {category && subs.length > 0 && (
          <Select
            allowDeselect={false}
            data={subs.map((sub) => ({
              value: sub,
              label: bugReportSubcategoryLabel(tr, category, sub),
            }))}
            label={tr("layout.bugReportModal.subcategory")}
            onChange={setSubcategory}
            placeholder={tr("layout.bugReportModal.selectSubcategory")}
            value={subcategory}
            withAsterisk
          />
        )}
        <Select
          allowDeselect={false}
          data={BUG_REPORT_LEVELS.map((l) => ({
            value: l,
            label: bugReportLevelLabel(tr, l),
          }))}
          description={bugReportLevelHint(tr, level)}
          label={tr("layout.bugReportModal.level")}
          onChange={(v) => v && setLevel(v as BugReportLevel)}
          value={level}
          withAsterisk
        />

        <Textarea
          autosize
          label={tr("layout.bugReportModal.whatTheProblemIs")}
          minRows={3}
          onChange={(e) => setDescription(e.currentTarget.value)}
          placeholder={tr("layout.bugReportModal.whatWentWrongTheStepsYou")}
          value={description}
          withAsterisk
        />

        <Switch
          checked={includeLogs}
          label={tr("layout.bugReportModal.attachConsoleLogsWithCount", {
            count: logCount,
          })}
          onChange={(e) => setIncludeLogs(e.currentTarget.checked)}
          size="sm"
        />
        <Text c="dimmed" size="xs">
          {tr("layout.bugReportModal.thePageUrlBrowserDetailsScreen")}
        </Text>
        <Anchor
          component={Link}
          href="/general/bug-reports"
          onClick={onClose}
          size="xs"
        >
          {tr("layout.bugReportModal.historyHint")}
        </Anchor>

        <Stack gap="xs">
          <PrimaryButton
            fullWidth
            leftSection={<IconBug size={16} />}
            loading={isPending}
            onClick={submit}
          >
            {tr("layout.bugReportModal.report")}
          </PrimaryButton>
          <CancelButton fullWidth onClick={onClose} />
        </Stack>
      </Stack>
    </Modal>
  );
}
