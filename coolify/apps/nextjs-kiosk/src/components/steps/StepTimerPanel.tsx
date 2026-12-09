"use client";

/**
 * StepTimerPanel — 作業中・一時停止中の工程の、大きな作業時間の表示。
 *
 * 現場ではタブレットから離れた位置で手を動かしているので、ヘッダーの小さな
 * 「作業 1:23」では読めなかった。数字を大きく（時:分:秒 — 秒が進むことで
 * 計測中だと分かる）、状態の色（作業中 = 緑 / 一時停止中 = 橙）を付けて、
 * 工程の画面の上に置く。
 *
 * 計測の値は一覧・作業中バーと同じ `useLiveElapsed`（同時作業は 1/n で按分）。
 * 予定作業時間があれば、それに対する進み具合の棒と、超えたら超過時間を出す。
 */

import { Group, Paper, Progress, Stack, Text } from "@mantine/core";
import { IconClockHour4, IconPlayerPause } from "@tabler/icons-react";
import { useI18n } from "@/components/I18nProvider";
import { fillMessage } from "@/lib/i18n";
import { formatElapsedClock, plannedRatio } from "@/lib/steps-core";
import { useLiveElapsed } from "./LiveElapsed";

export function StepTimerPanel({
  workedMs,
  running,
  concurrentCount,
  plannedWorkHours,
}: {
  workedMs: number;
  /** 自分が作業中（= 計測が進む）。一時停止中は false。 */
  running: boolean;
  concurrentCount: number;
  plannedWorkHours: number | null;
}) {
  const { m } = useI18n();
  const rate = 1 / Math.max(1, concurrentCount);
  const ms = useLiveElapsed(workedMs, running, rate);
  const ratio = plannedRatio(ms, plannedWorkHours);
  const over = ratio != null && ratio > 1;
  const color = !running ? "orange" : over ? "red" : "green";
  const plannedMs = (plannedWorkHours ?? 0) * 3600 * 1000;

  return (
    <Paper
      p="lg"
      radius="md"
      style={{
        borderLeft: `6px solid var(--mantine-color-${color}-6)`,
      }}
      withBorder
    >
      <Stack gap="xs">
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Group gap={6} wrap="nowrap">
            {running ? (
              <IconClockHour4 size={22} />
            ) : (
              <IconPlayerPause size={22} />
            )}
            <Text fw={600} size="lg">
              {m.steps.timer.label}
            </Text>
          </Group>
          <Text c={`${color}.5`} fw={700} size="lg">
            {running ? m.steps.state.working : m.steps.state.paused}
          </Text>
        </Group>
        {/* data-elapsed: 時刻で変わる値の印（マニュアル撮影で塗りつぶす —
            tools/docs-screenshots/manifest.ts）。 */}
        <Text
          aria-live="off"
          c={over ? "red.5" : undefined}
          data-elapsed
          ff="monospace"
          fw={700}
          lh={1}
          style={{
            fontSize: "clamp(3.5rem, 12vw, 6rem)",
            fontVariantNumeric: "tabular-nums",
            letterSpacing: "0.02em",
          }}
          ta="center"
        >
          {formatElapsedClock(ms)}
        </Text>
        {ratio != null && (
          <Stack gap={4}>
            <Progress
              color={over ? "red" : running ? "green" : "orange"}
              radius="xl"
              size="lg"
              value={Math.min(100, ratio * 100)}
            />
            <Text
              c={over ? "red.5" : "dimmed"}
              data-elapsed
              fw={over ? 700 : undefined}
              size="md"
              ta="right"
            >
              {over
                ? fillMessage(m.steps.timer.over, {
                    t: formatElapsedClock(ms - plannedMs),
                  })
                : fillMessage(m.steps.timer.planned, {
                    t: formatElapsedClock(plannedMs),
                  })}
            </Text>
          </Stack>
        )}
        {concurrentCount > 1 && (
          <Text c="dimmed" size="sm" ta="center">
            {fillMessage(m.steps.timer.concurrent, { n: concurrentCount })}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
