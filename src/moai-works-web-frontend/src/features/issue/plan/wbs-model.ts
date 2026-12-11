import type { IssueLinkType, IssuePlanLink, IssueSummary } from '@/shared/api/types';

/**
 * WBS(간트) 탭의 계산 — 줄 차례(하위 구조) · 막대(날짜) · 날짜 축 · 끌기의 결과(2026-12-11, 일감 #1019).
 * 화면(WbsView)은 이것으로 그리고, 놓을 때 보낼 값을 여기서 받는다. 날짜는 yyyy-MM-dd 글을 날 수(1970-01-01 부터)로 바꿔 센다(시간대 없음).
 */

const DAY_MS = 86_400_000;

/** yyyy-MM-dd → 날 수 */
export function dayOf(date: string): number {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** 날 수 → yyyy-MM-dd */
export function dateOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** 그 날의 요일 — 0 = 일요일 … 6 = 토요일 */
export function weekdayOf(day: number): number {
  return new Date(day * DAY_MS).getUTCDay();
}

/**
 * 막대 — 기간(range: 시작 → 끝, 끝도 그날에 든다) · 완료 기한만(due) · 날짜 없음(none).
 * 기간은 시작일 → 완료 예정일. 완료 예정일이 없으면 완료 기한까지, 한쪽만 있으면 그 하루다.
 */
export type WbsBar =
  | { kind: 'range'; start: number; end: number }
  | { kind: 'due'; day: number }
  | { kind: 'none' };

export function barOf(item: Pick<IssueSummary, 'startDate' | 'plannedEndDate' | 'dueDate'>): WbsBar {
  const start = item.startDate ? dayOf(item.startDate) : null;
  const planned = item.plannedEndDate ? dayOf(item.plannedEndDate) : null;
  const due = item.dueDate ? dayOf(item.dueDate) : null;
  if (start !== null) {
    const end = planned ?? due ?? start;
    return { kind: 'range', start, end: Math.max(start, end) };
  }
  if (planned !== null) {
    return { kind: 'range', start: planned, end: planned };
  }
  if (due !== null) {
    return { kind: 'due', day: due };
  }
  return { kind: 'none' };
}

/** 한 줄 — 일감과 들여쓰기 깊이, 하위가 있는지(이 화면에 실린 것 가운데) */
export interface WbsRow {
  item: IssueSummary;
  depth: number;
  hasChildren: boolean;
}

/**
 * 줄 차례 — 상위 아래에 하위(번호순)를 둔다. 상위가 실리지 않은 일감(닫혀서 빠졌거나 다른 프로젝트)은 맨 위 줄이다.
 * 접은 상위의 하위는 빠진다. keep 을 주면 그 번호들과 그 상위들만 남긴다(찾기).
 */
export function wbsRows(items: readonly IssueSummary[], collapsed: ReadonlySet<number>, keep?: ReadonlySet<number>): WbsRow[] {
  const byNumber = new Map(items.map((i) => [i.number, i]));
  const children = new Map<number, IssueSummary[]>();
  const roots: IssueSummary[] = [];
  for (const item of [...items].sort((a, b) => a.number - b.number)) {
    if (item.parent !== null && byNumber.has(item.parent)) {
      const list = children.get(item.parent) ?? [];
      list.push(item);
      children.set(item.parent, list);
    } else {
      roots.push(item);
    }
  }
  let shown: Set<number> | null = null;
  if (keep) {
    shown = new Set();
    for (const n of keep) {
      // 맞은 일감과 그 위의 상위들 — 순환이 있어도 멈춘다
      for (let cur: IssueSummary | undefined = byNumber.get(n); cur && !shown.has(cur.number); cur = cur.parent === null ? undefined : byNumber.get(cur.parent)) {
        shown.add(cur.number);
      }
    }
  }
  const rows: WbsRow[] = [];
  const seen = new Set<number>();
  const walk = (item: IssueSummary, depth: number) => {
    if (seen.has(item.number) || (shown && !shown.has(item.number))) {
      return;
    }
    seen.add(item.number);
    const kids = (children.get(item.number) ?? []).filter((k) => !shown || shown.has(k.number));
    rows.push({ item, depth, hasChildren: kids.length > 0 });
    if (!collapsed.has(item.number)) {
      kids.forEach((k) => walk(k, depth + 1));
    }
  };
  roots.forEach((r) => walk(r, 0));
  return rows;
}

/** 하위(손자까지)의 막대를 모두 덮는 기간 — 상위 일감의 요약 막대. 날짜 있는 하위가 없으면 null */
export function summarySpan(number: number, items: readonly IssueSummary[]): { start: number; end: number } | null {
  const children = new Map<number, IssueSummary[]>();
  for (const item of items) {
    if (item.parent !== null) {
      children.set(item.parent, [...(children.get(item.parent) ?? []), item]);
    }
  }
  let start = Infinity;
  let end = -Infinity;
  const seen = new Set<number>([number]);
  const stack = [...(children.get(number) ?? [])];
  while (stack.length > 0) {
    const item = stack.pop()!;
    if (seen.has(item.number)) {
      continue;
    }
    seen.add(item.number);
    const bar = barOf(item);
    if (bar.kind === 'range') {
      start = Math.min(start, bar.start);
      end = Math.max(end, bar.end);
    } else if (bar.kind === 'due') {
      start = Math.min(start, bar.day);
      end = Math.max(end, bar.day);
    }
    stack.push(...(children.get(item.number) ?? []));
  }
  return start === Infinity ? null : { start, end };
}

/** 날짜 축의 단위 — 하루의 너비(px) */
export type WbsScale = 'day' | 'week' | 'month';
export const dayWidth: Record<WbsScale, number> = { day: 32, week: 12, month: 4 };

/**
 * 날짜 축의 범위 — 막대 · 기한 · 오늘을 모두 덮고, 앞뒤로 한 주씩 더한 뒤 월요일부터 일요일까지로 맞춘다. 적어도 6주.
 */
export function axisRange(items: readonly IssueSummary[], today: number): { start: number; end: number } {
  let min = today;
  let max = today;
  for (const item of items) {
    const bar = barOf(item);
    if (bar.kind === 'range') {
      min = Math.min(min, bar.start);
      max = Math.max(max, bar.end);
    } else if (bar.kind === 'due') {
      min = Math.min(min, bar.day);
      max = Math.max(max, bar.day);
    }
  }
  min -= 7;
  max += 14;
  const start = min - ((weekdayOf(min) + 6) % 7);   // 그 주의 월요일
  let end = max + ((7 - weekdayOf(max)) % 7);        // 그 주의 일요일
  if (end - start + 1 < 42) {
    end = start + 41;
  }
  return { start, end };
}

/** 막대를 끄는 곳 — 가운데(옮기기) · 앞 끝(시작일) · 뒤 끝(끝날) · 기한 표시(기한) · 날짜 없는 줄(새 기간) */
export type BarDragMode = 'move' | 'start' | 'end' | 'due' | 'create';

/**
 * 끈 결과의 날짜 — 하루 단위. 앞 끝을 끝날보다 뒤로, 뒤 끝을 시작보다 앞으로 끌면 그 날에 멈춘다.
 * create 는 누른 날(start)부터 지금 날(start + delta)까지 — 거꾸로 끌어도 앞뒤를 맞춘다.
 */
export function draggedDates(mode: BarDragMode, from: { start: number; end: number }, delta: number): { start: number; end: number } {
  switch (mode) {
    case 'move':
    case 'due':
      return { start: from.start + delta, end: from.end + delta };
    case 'start':
      return { start: Math.min(from.start + delta, from.end), end: from.end };
    case 'end':
      return { start: from.start, end: Math.max(from.end + delta, from.start) };
    case 'create': {
      const other = from.start + delta;
      return { start: Math.min(from.start, other), end: Math.max(from.start, other) };
    }
  }
}

/** 놓으면 보낼 고치기 — 기한 표시는 완료 기한만, 그 밖은 시작일 · 완료 예정일 */
export function datePatch(mode: BarDragMode, dates: { start: number; end: number }): { startDate?: string; plannedEndDate?: string; dueDate?: string } {
  if (mode === 'due') {
    return { dueDate: dateOf(dates.start) };
  }
  return { startDate: dateOf(dates.start), plannedEndDate: dateOf(dates.end) };
}

/**
 * 끈 일감(dragged)을 놓은 일감(target) 아래로 옮길 수 있나 — 자기 자신 · 자기 하위(손자까지)에는 못 놓는다(순환).
 * 이미 그 상위 아래면 바꿀 것이 없다. 깊이 한도 · 다른 프로젝트는 서버가 판정한다
 */
export function canNestUnder(dragged: number, target: number | null, items: readonly IssueSummary[]): boolean {
  const byNumber = new Map(items.map((i) => [i.number, i]));
  const current = byNumber.get(dragged)?.parent ?? null;
  if (target === current) {
    return false;
  }
  if (target === null) {
    return true;
  }
  const seen = new Set<number>();
  for (let cur: number | null = target; cur !== null && !seen.has(cur); cur = byNumber.get(cur)?.parent ?? null) {
    if (cur === dragged) {
      return false;
    }
    seen.add(cur);
  }
  return true;
}

/** 끝 점을 끌어 놓은 뒤 고르는 것 — 선행(끈 일감이 먼저) · 후행(놓은 일감이 먼저) · 관련 */
export type LinkChoice = 'precedes' | 'follows' | 'relates';

/** 고른 것 → 거는 연결(원본 번호 · 대상 번호 · 종류). 후행은 놓은 일감이 원본인 선행이다 */
export function linkOf(from: number, to: number, choice: LinkChoice): { source: number; target: number; type: IssueLinkType } {
  switch (choice) {
    case 'precedes':
      return { source: from, target: to, type: 'PRECEDES' };
    case 'follows':
      return { source: to, target: from, type: 'PRECEDES' };
    case 'relates':
      return { source: from, target: to, type: 'RELATES' };
  }
}

/** 두 일감 사이에 이미 연결이 있나 — 한 쌍에 하나뿐이다(서버 409 ISSUE_LINK_EXISTS) */
export function linked(links: readonly IssuePlanLink[], a: number, b: number): boolean {
  return links.some((l) => (l.source === a && l.target === b) || (l.source === b && l.target === a));
}

/** 선행인데 앞 일감이 뒤 일감 시작보다 늦게 끝나는가 — 화살표를 경고색으로 그린다 */
export function lateLink(link: IssuePlanLink, bars: ReadonlyMap<number, WbsBar>): boolean {
  if (link.type !== 'PRECEDES') {
    return false;
  }
  const a = bars.get(link.source);
  const b = bars.get(link.target);
  if (!a || !b || a.kind === 'none' || b.kind === 'none') {
    return false;
  }
  const aEnd = a.kind === 'range' ? a.end : a.day;
  const bStart = b.kind === 'range' ? b.start : b.day;
  return aEnd >= bStart;
}
