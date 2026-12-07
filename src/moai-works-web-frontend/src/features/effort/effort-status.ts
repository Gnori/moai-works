import { issueStatuses, type EffortGroupBy, type EffortRow, type IssueStatus } from '@/shared/api/types';
import { statusGroupChart } from '@/theme/tokens';

/**
 * 공수 집계의 상태 차트(2026-12-07 사용자: "차트로 더 만들어줘" · "전체, 상태별 집계 차트", 일감 #784).
 *
 * <p>전체 차트는 상태 하나하나를 한 색 막대로(상태 차례) 그리고, 줄마다 쌓는 차트는 색이 여섯을 넘지 않게 상태를 여섯 묶음으로 모은다
 * — 등록 · 확인(요구사항 확인요청 · 요구사항 확인완료 · 확인요청 · 확인완료) · 진행(진행 · 테스트) · 보류 · 완료(완료 · 종료) · 취소.
 * 색은 테마 토큰 statusGroupChart(검사 도구로 라이트 · 다크 · 색각 이상을 통과한 차례). 라이트의 일부 색은 바탕 대비가 낮아
 * 범례와 표에 수를 늘 글로 함께 적는다.
 */
export const statusGroups = ['registered', 'review', 'progress', 'hold', 'done', 'cancelled'] as const;
export type StatusGroup = (typeof statusGroups)[number];

export const statusGroupMembers: Record<StatusGroup, readonly IssueStatus[]> = {
  registered: ['NEW'],
  review: ['REQUIREMENT_REVIEW', 'REQUIREMENT_CONFIRMED', 'REVIEW', 'CONFIRMED'],
  progress: ['IN_PROGRESS', 'TESTING'],
  hold: ['ON_HOLD'],
  done: ['DONE', 'CLOSED'],
  cancelled: ['CANCELLED'],
};

/** 묶음 색 — 라이트 · 다크 따로 고른 단계(같은 여섯 색상) */
export const statusGroupColors: Record<'light' | 'dark', Record<StatusGroup, string>> = statusGroupChart;

/** 상태별 수 → 묶음별 수 */
export function groupStatusCounts(counts: Partial<Record<IssueStatus, number>> | null | undefined): Record<StatusGroup, number> {
  const out = Object.fromEntries(statusGroups.map((g) => [g, 0])) as Record<StatusGroup, number>;
  for (const group of statusGroups) {
    for (const status of statusGroupMembers[group]) {
      out[group] += counts?.[status] ?? 0;
    }
  }
  return out;
}

/** 전체 차트의 줄 — 수가 있는 상태만, 상태 차례. share 는 전체에서 차지하는 %(소수 첫째 자리) */
export function statusBars(counts: Partial<Record<IssueStatus, number>>): { status: IssueStatus; count: number; share: number }[] {
  const total = issueStatuses.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  return issueStatuses
    .filter((s) => (counts[s] ?? 0) > 0)
    .map((status) => {
      const count = counts[status] ?? 0;
      return { status, count, share: total > 0 ? Math.round((count / total) * 1000) / 10 : 0 };
    });
}

/** 쌓는 차트에 그릴 줄의 수 상한 — 기간이 아닌 기준은 등록 일감이 많은 줄부터 */
export const STACKED_ROW_LIMIT = 12;

/**
 * 쌓는 차트의 줄 — 일감으로 모으면 없다(줄마다 등록 수가 없다). 기간(날 · 주 · 달)은 차례 그대로 모두,
 * 그 밖은 등록 일감이 있는 줄을 많은 것부터 상한까지. omitted 는 상한 때문에 뺀 줄 수.
 */
export function stackedRows(rows: EffortRow[], groupBy: EffortGroupBy): { rows: EffortRow[]; omitted: number } {
  if (groupBy === 'issue') {
    return { rows: [], omitted: 0 };
  }
  if (groupBy === 'day' || groupBy === 'week' || groupBy === 'month') {
    return { rows, omitted: 0 };
  }
  const withIssues = rows.filter((r) => (r.registeredCount ?? 0) > 0).sort((a, b) => (b.registeredCount ?? 0) - (a.registeredCount ?? 0));
  return { rows: withIssues.slice(0, STACKED_ROW_LIMIT), omitted: Math.max(0, withIssues.length - STACKED_ROW_LIMIT) };
}
