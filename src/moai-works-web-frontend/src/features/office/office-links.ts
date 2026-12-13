import { openIssueStatuses } from '@/shared/api/types';

/** 일감 목록의 주소 조건 — 열린 상태만 + 더할 조건(팀 사무실에서 목록으로 갈 때, 일감 #1058) */
export function openStatusSearch(extra = ''): string {
  return [...openIssueStatuses.map((s) => `status=${s}`), extra].filter(Boolean).join('&');
}
