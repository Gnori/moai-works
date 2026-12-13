import { describe, expect, it } from 'vitest';

import { projectViewOf, projectViews } from './project-views';

describe('프로젝트 홈의 보기 (일감 #1076)', () => {
  it('탭 차례는 팀 사무실 · 일감 · WBS · 칸반 보드 · 공수', () => {
    expect(projectViews).toEqual(['office', 'list', 'wbs', 'board', 'effort']);
  });

  it('view 가 없으면 팀 사무실, 있으면 그 보기', () => {
    expect(projectViewOf(new URLSearchParams())).toBe('office');
    expect(projectViewOf(new URLSearchParams('view=list&status=NEW'))).toBe('list');
    expect(projectViewOf(new URLSearchParams('view=effort&range=all'))).toBe('effort');
    expect(projectViewOf(new URLSearchParams('view=office'))).toBe('office');
  });

  it('view 없이 목록 조건만 단 예전 링크(목록이 기본이던 때)는 일감 목록으로', () => {
    expect(projectViewOf(new URLSearchParams('status=NEW&module=api'))).toBe('list');
    expect(projectViewOf(new URLSearchParams('view=unknown'))).toBe('list');
  });
});
