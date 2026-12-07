import { describe, expect, it } from 'vitest';

import { defaultIssueColumns, isDefaultIssueColumns, parseIssueColumns, toggleIssueColumn } from './issue-columns';

describe('일감 목록 칸 설정 읽기 · 바꾸기 (일감 #779)', () => {
  it('저장한 값이 없거나 깨졌으면 기본 칸 — 담당자 · 관리자는 기본이 아니다', () => {
    expect(parseIssueColumns(null)).toEqual([...defaultIssueColumns]);
    expect(parseIssueColumns('{not json')).toEqual([...defaultIssueColumns]);
    expect(parseIssueColumns('{"assignee":true}')).toEqual([...defaultIssueColumns]);
    expect(defaultIssueColumns).not.toContain('assignee');
    expect(defaultIssueColumns).not.toContain('manager');
  });

  it('모르는 key · 겹친 key 는 버리고 정해진 차례로 맞춘다 · 빈 배열은 고른 값이다', () => {
    expect(parseIssueColumns(JSON.stringify(['updatedAt', 'assignee', 'nope', 'assignee', 3]))).toEqual(['assignee', 'updatedAt']);
    expect(parseIssueColumns('[]')).toEqual([]);
  });

  it('켜면 차례 자리에 들어가고 끄면 빠진다', () => {
    expect(toggleIssueColumn(['type', 'dueDate'], 'manager')).toEqual(['type', 'manager', 'dueDate']);
    expect(toggleIssueColumn(['type', 'manager', 'dueDate'], 'manager')).toEqual(['type', 'dueDate']);
  });

  it('기본 칸인지 — 차례와 상관없이 같은 칸이면 기본', () => {
    expect(isDefaultIssueColumns([...defaultIssueColumns].reverse())).toBe(true);
    expect(isDefaultIssueColumns(toggleIssueColumn(defaultIssueColumns, 'assignee'))).toBe(false);
  });
});
