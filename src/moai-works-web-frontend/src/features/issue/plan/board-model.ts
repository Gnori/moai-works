import { needsStatusReason } from '@/features/issue/issue-form';
import {
  confirmStatuses,
  issuePriorities,
  openIssueStatuses,
  type IssueStatus,
  type IssueSummary,
} from '@/shared/api/types';

/**
 * 칸반 탭의 계산 — 열(상태) · 카드 차례 · 거르기 · 놓을 수 있는지(2026-12-11, 일감 #1020).
 * 열은 열린 상태 여덟과 완료. 종료는 사람이 완료를 확인해 닫는 마지막 단계라 보드에 두지 않는다(사용자 2026-12-11 「칸반에는 종료는 안나와야겠지?」).
 * 취소는 「취소도」를 켜면 보인다.
 */
export function boardStatuses(showCancelled: boolean): IssueStatus[] {
  return [...openIssueStatuses, 'DONE', ...(showCancelled ? (['CANCELLED'] as const) : [])];
}

/** 보드가 서버에 달라는 상태 — 열린 것 + 완료(+ 취소) */
export function boardStatusQuery(showCancelled: boolean): string[] {
  return showCancelled ? ['open', 'DONE', 'CANCELLED'] : ['open', 'DONE'];
}

/** 열 안 차례 — 우선순위(긴급부터) → 번호 */
export function byPriority(a: IssueSummary, b: IssueSummary): number {
  return issuePriorities.indexOf(a.priority) - issuePriorities.indexOf(b.priority) || a.number - b.number;
}

export interface BoardColumn {
  status: IssueStatus;
  items: IssueSummary[];
}

export function boardColumns(items: readonly IssueSummary[], statuses: readonly IssueStatus[]): BoardColumn[] {
  return statuses.map((status) => ({ status, items: items.filter((i) => i.status === status).sort(byPriority) }));
}

/** 보드 거르기 — 찾기(제목 · #번호) · 유형 · 담당자(아이디, none = 없음) · 모듈 key · 우선순위. 빈 칸은 모두 */
export interface BoardFilter {
  q: string;
  type: string;
  assignee: string;
  module: string;
  priority: string;
}

export const emptyBoardFilter: BoardFilter = { q: '', type: '', assignee: '', module: '', priority: '' };

export function filterBoard(items: readonly IssueSummary[], f: BoardFilter): IssueSummary[] {
  const q = f.q.trim().toLowerCase();
  const number = /^#?(\d+)$/.exec(q)?.[1];
  return items.filter(
    (i) =>
      (q === '' || (number !== undefined ? String(i.number) === number : i.title.toLowerCase().includes(q))) &&
      (f.type === '' || i.type === f.type) &&
      (f.assignee === '' || (f.assignee === 'none' ? i.assignee === null : i.assignee?.id === f.assignee)) &&
      (f.module === '' || i.modules.some((m) => m.key === f.module)) &&
      (f.priority === '' || i.priority === f.priority),
  );
}

/**
 * 카드를 이 열에 놓으면 — same(제자리) · blocked(확인완료는 관리자만 — 가리기만, 판정은 api) · reason(까닭 창을 먼저) · ok(바로 바꾼다).
 * 까닭 규칙은 상태 바꾸기 메뉴와 같다(needsStatusReason)
 */
export type DropKind = 'same' | 'blocked' | 'reason' | 'ok';

export function dropKind(from: IssueStatus, to: IssueStatus, canConfirm: boolean): DropKind {
  if (from === to) {
    return 'same';
  }
  if (confirmStatuses.includes(to) && !canConfirm) {
    return 'blocked';
  }
  return needsStatusReason(from, to) ? 'reason' : 'ok';
}
