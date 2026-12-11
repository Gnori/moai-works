import type { IssueSummary } from '@/shared/api/types';

import { boardColumns, boardStatuses, boardStatusQuery, dropKind, emptyBoardFilter, filterBoard } from './board-model';
import {
  axisRange,
  barOf,
  canNestUnder,
  dateOf,
  datePatch,
  dayOf,
  draggedDates,
  lateLink,
  linked,
  linkOf,
  summarySpan,
  wbsRows,
  weekdayOf,
} from './wbs-model';

/** 시험용 일감 줄 — 필요한 칸만 바꾼다 */
function issue(number: number, extra: Partial<IssueSummary> = {}): IssueSummary {
  return {
    number,
    project: { key: 'p', name: 'P' } as IssueSummary['project'],
    type: 'feature',
    title: `일감 ${number}`,
    status: 'NEW',
    priority: 'NORMAL',
    manager: null,
    assignee: null,
    parent: null,
    dueDate: null,
    startDate: null,
    plannedEndDate: null,
    completedOn: null,
    closedOn: null,
    updatedAt: '2026-12-11T00:00:00Z',
    childCount: 0,
    overdue: false,
    estimatedHours: null,
    spentHours: 0,
    agentSession: null,
    modules: [],
    rowVersion: 0,
    ...extra,
  };
}

describe('WBS — 날짜', () => {
  it('yyyy-MM-dd ↔ 날 수, 요일', () => {
    const day = dayOf('2026-12-11');
    expect(dateOf(day)).toBe('2026-12-11');
    expect(dateOf(day + 21)).toBe('2027-01-01');
    expect(weekdayOf(day)).toBe(5); // 금요일
  });

  it('막대 — 시작 → 완료 예정, 예정이 없으면 기한까지, 한쪽만이면 하루, 기한만이면 ◆, 없으면 없음', () => {
    const d = dayOf;
    expect(barOf(issue(1, { startDate: '2026-12-07', plannedEndDate: '2026-12-09' }))).toEqual({ kind: 'range', start: d('2026-12-07'), end: d('2026-12-09') });
    expect(barOf(issue(1, { startDate: '2026-12-07', dueDate: '2026-12-12' }))).toEqual({ kind: 'range', start: d('2026-12-07'), end: d('2026-12-12') });
    expect(barOf(issue(1, { startDate: '2026-12-07' }))).toEqual({ kind: 'range', start: d('2026-12-07'), end: d('2026-12-07') });
    expect(barOf(issue(1, { plannedEndDate: '2026-12-09' }))).toEqual({ kind: 'range', start: d('2026-12-09'), end: d('2026-12-09') });
    expect(barOf(issue(1, { dueDate: '2026-12-12' }))).toEqual({ kind: 'due', day: d('2026-12-12') });
    expect(barOf(issue(1))).toEqual({ kind: 'none' });
    // 완료 예정이 시작보다 앞이면 시작 하루로 접는다
    expect(barOf(issue(1, { startDate: '2026-12-09', plannedEndDate: '2026-12-07' }))).toEqual({ kind: 'range', start: d('2026-12-09'), end: d('2026-12-09') });
  });

  it('날짜 축 — 월요일부터 일요일까지, 앞뒤 여유, 적어도 6주', () => {
    const today = dayOf('2026-12-11');
    const axis = axisRange([issue(1, { startDate: '2026-12-01', plannedEndDate: '2027-03-01' })], today);
    expect(weekdayOf(axis.start)).toBe(1);
    expect(weekdayOf(axis.end)).toBe(0);
    expect(axis.start).toBeLessThanOrEqual(dayOf('2026-12-01') - 7);
    expect(axis.end).toBeGreaterThanOrEqual(dayOf('2027-03-01') + 14);
    const empty = axisRange([], today);
    expect(empty.end - empty.start + 1).toBeGreaterThanOrEqual(42);
  });
});

describe('WBS — 끌기', () => {
  const from = { start: 100, end: 104 };

  it('가운데는 둘 다, 앞 · 뒤 끝은 한쪽만 — 넘어가면 그 날에 멈춘다', () => {
    expect(draggedDates('move', from, 3)).toEqual({ start: 103, end: 107 });
    expect(draggedDates('start', from, -2)).toEqual({ start: 98, end: 104 });
    expect(draggedDates('start', from, 9)).toEqual({ start: 104, end: 104 });
    expect(draggedDates('end', from, 2)).toEqual({ start: 100, end: 106 });
    expect(draggedDates('end', from, -9)).toEqual({ start: 100, end: 100 });
    expect(draggedDates('due', { start: 100, end: 100 }, -1)).toEqual({ start: 99, end: 99 });
  });

  it('날짜 없는 줄 — 누른 날부터 끈 날까지, 거꾸로 끌어도', () => {
    expect(draggedDates('create', { start: 100, end: 100 }, 3)).toEqual({ start: 100, end: 103 });
    expect(draggedDates('create', { start: 100, end: 100 }, -3)).toEqual({ start: 97, end: 100 });
  });

  it('보낼 고치기 — 기한 ◆ 는 완료 기한만, 그 밖은 시작일 · 완료 예정일', () => {
    const d = dayOf('2026-12-11');
    expect(datePatch('due', { start: d, end: d })).toEqual({ dueDate: '2026-12-11' });
    expect(datePatch('move', { start: d, end: d + 2 })).toEqual({ startDate: '2026-12-11', plannedEndDate: '2026-12-13' });
  });
});

describe('WBS — 줄 · 하위', () => {
  const items = [
    issue(1),
    issue(2, { parent: 1, startDate: '2026-12-07', plannedEndDate: '2026-12-09' }),
    issue(3, { parent: 2, dueDate: '2026-12-15' }),
    issue(4, { parent: 99 }), // 상위가 이 화면에 없다 — 맨 위 줄
    issue(5, { parent: 1, title: '찾을 말' }),
  ];

  it('상위 아래에 하위를 들여 쓰고, 접으면 하위가 빠진다', () => {
    expect(wbsRows(items, new Set()).map((r) => [r.item.number, r.depth, r.hasChildren])).toEqual([
      [1, 0, true],
      [2, 1, true],
      [3, 2, false],
      [5, 1, false],
      [4, 0, false],
    ]);
    expect(wbsRows(items, new Set([2])).map((r) => r.item.number)).toEqual([1, 2, 5, 4]);
  });

  it('찾기 — 맞은 일감과 그 상위만', () => {
    expect(wbsRows(items, new Set(), new Set([3])).map((r) => r.item.number)).toEqual([1, 2, 3]);
  });

  it('상위의 요약 막대는 손자까지 덮는다', () => {
    expect(summarySpan(1, items)).toEqual({ start: dayOf('2026-12-07'), end: dayOf('2026-12-15') });
    expect(summarySpan(5, items)).toBeNull();
  });

  it('하위로 옮기기 — 자기 자신 · 자기 하위 · 지금 상위에는 못 놓고, 맨 위로는 된다', () => {
    expect(canNestUnder(2, 2, items)).toBe(false);
    expect(canNestUnder(1, 3, items)).toBe(false); // 손자 아래 — 순환
    expect(canNestUnder(2, 1, items)).toBe(false); // 이미 그 아래
    expect(canNestUnder(3, 5, items)).toBe(true);
    expect(canNestUnder(2, null, items)).toBe(true);
    expect(canNestUnder(1, null, items)).toBe(false); // 이미 맨 위
  });
});

describe('WBS — 연결', () => {
  it('고른 것 → 연결. 후행은 놓은 일감이 먼저인 선행', () => {
    expect(linkOf(1, 2, 'precedes')).toEqual({ source: 1, target: 2, type: 'PRECEDES' });
    expect(linkOf(1, 2, 'follows')).toEqual({ source: 2, target: 1, type: 'PRECEDES' });
    expect(linkOf(1, 2, 'relates')).toEqual({ source: 1, target: 2, type: 'RELATES' });
  });

  it('한 쌍에 이미 연결이 있나 — 방향과 상관없이', () => {
    const links = [{ id: 'a', source: 1, target: 2, type: 'PRECEDES' as const }];
    expect(linked(links, 2, 1)).toBe(true);
    expect(linked(links, 1, 3)).toBe(false);
  });

  it('선행이 뒤 일감 시작보다 늦게 끝나면 경고', () => {
    const bars = new Map([
      [1, barOf(issue(1, { startDate: '2026-12-07', plannedEndDate: '2026-12-10' }))],
      [2, barOf(issue(2, { startDate: '2026-12-10', plannedEndDate: '2026-12-12' }))],
      [3, barOf(issue(3, { startDate: '2026-12-11', plannedEndDate: '2026-12-12' }))],
    ]);
    expect(lateLink({ id: 'a', source: 1, target: 2, type: 'PRECEDES' }, bars)).toBe(true);
    expect(lateLink({ id: 'b', source: 1, target: 3, type: 'PRECEDES' }, bars)).toBe(false);
    expect(lateLink({ id: 'c', source: 1, target: 2, type: 'RELATES' }, bars)).toBe(false);
  });
});

describe('칸반', () => {
  it('열 — 열린 상태와 완료, 종료는 없고 취소는 켜면', () => {
    expect(boardStatuses(false)).toContain('DONE');
    expect(boardStatuses(false)).not.toContain('CLOSED');
    expect(boardStatuses(false)).not.toContain('CANCELLED');
    expect(boardStatuses(true)).toContain('CANCELLED');
    expect(boardStatusQuery(false)).toEqual(['open', 'DONE']);
  });

  it('열 안은 우선순위(긴급부터) → 번호', () => {
    const cols = boardColumns([issue(3), issue(1, { priority: 'LOW' }), issue(2, { priority: 'URGENT' }), issue(4, { status: 'DONE' })], ['NEW', 'DONE']);
    expect(cols[0]?.items.map((i) => i.number)).toEqual([2, 3, 1]);
    expect(cols[1]?.items.map((i) => i.number)).toEqual([4]);
  });

  it('거르기 — 찾기 · 유형 · 담당자(없음 포함) · 모듈 · 우선순위', () => {
    const person = { id: 'u1', username: 'u1', name: '하나' } as unknown as IssueSummary['assignee'];
    const items = [
      issue(1, { title: 'WBS 화면', assignee: person }),
      issue(2, { type: 'bug', priority: 'HIGH', modules: [{ key: 'api', name: 'api' }] as IssueSummary['modules'] }),
    ];
    const pick = (f: Partial<typeof emptyBoardFilter>) => filterBoard(items, { ...emptyBoardFilter, ...f }).map((i) => i.number);
    expect(pick({})).toEqual([1, 2]);
    expect(pick({ q: 'wbs' })).toEqual([1]);
    expect(pick({ q: '#2' })).toEqual([2]);
    expect(pick({ type: 'bug' })).toEqual([2]);
    expect(pick({ assignee: 'u1' })).toEqual([1]);
    expect(pick({ assignee: 'none' })).toEqual([2]);
    expect(pick({ module: 'api' })).toEqual([2]);
    expect(pick({ priority: 'HIGH' })).toEqual([2]);
  });

  it('놓기 — 제자리 · 확인완료는 관리자만 · 까닭이 필요한 상태 · 바로', () => {
    expect(dropKind('NEW', 'NEW', false)).toBe('same');
    expect(dropKind('REVIEW', 'CONFIRMED', false)).toBe('blocked');
    expect(dropKind('REVIEW', 'CONFIRMED', true)).toBe('ok');
    expect(dropKind('IN_PROGRESS', 'ON_HOLD', false)).toBe('reason');
    expect(dropKind('IN_PROGRESS', 'CANCELLED', false)).toBe('reason');
    expect(dropKind('NEW', 'IN_PROGRESS', false)).toBe('ok');
  });
});
