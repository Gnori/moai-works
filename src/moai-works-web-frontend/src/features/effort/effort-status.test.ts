import { describe, expect, it } from 'vitest';

import type { EffortRow } from '@/shared/api/types';

import { groupStatusCounts, STACKED_ROW_LIMIT, stackedRows, statusBars } from './effort-status';

function row(key: string, registeredCount: number | null): EffortRow {
  return {
    key, label: key, project: null, issue: null, person: null, type: null, period: null, periodEnd: null,
    estimatedHours: null, actualHours: 0, diffHours: null, ratio: null, issueCount: 0, logCount: 0,
    registeredCount, statusCounts: registeredCount === null ? null : { NEW: registeredCount },
  };
}

describe('상태 차트 값 (일감 #784)', () => {
  it('상태를 여섯 묶음으로 모은다 — 확인 넷 · 진행 · 테스트 · 완료 · 종료', () => {
    expect(groupStatusCounts({ NEW: 1, REQUIREMENT_REVIEW: 1, CONFIRMED: 2, IN_PROGRESS: 3, TESTING: 1, DONE: 4, CLOSED: 1, CANCELLED: 2 })).toEqual({
      registered: 1, review: 3, progress: 4, hold: 0, done: 5, cancelled: 2,
    });
    expect(groupStatusCounts(null)).toEqual({ registered: 0, review: 0, progress: 0, hold: 0, done: 0, cancelled: 0 });
  });

  it('전체 막대는 수가 있는 상태만 상태 차례로, 비율은 소수 첫째 자리', () => {
    expect(statusBars({ DONE: 2, NEW: 1 })).toEqual([
      { status: 'NEW', count: 1, share: 33.3 },
      { status: 'DONE', count: 2, share: 66.7 },
    ]);
  });

  it('쌓는 차트의 줄 — 일감 기준은 없고, 기간은 그대로, 그 밖은 등록이 많은 것부터 상한까지', () => {
    expect(stackedRows([row('a', null)], 'issue').rows).toEqual([]);
    const days = [row('2026-11-01', 0), row('2026-11-02', 3)];
    expect(stackedRows(days, 'day').rows.map((r) => r.key)).toEqual(['2026-11-01', '2026-11-02']);
    const many = Array.from({ length: STACKED_ROW_LIMIT + 3 }, (_, i) => row(`p${i}`, i));
    const picked = stackedRows(many, 'project');
    // 0 인 줄은 빼고(p0), 많은 것부터 상한까지, 남은 수를 알린다
    expect(picked.rows[0]?.key).toBe(`p${STACKED_ROW_LIMIT + 2}`);
    expect(picked.rows).toHaveLength(STACKED_ROW_LIMIT);
    expect(picked.omitted).toBe(2);
  });
});
