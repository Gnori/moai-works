import { useCallback, useEffect, useState } from 'react';

import { readSetting, removeSetting, storageKeys, writeSetting } from '@/shared/lib/storage';

/**
 * 일감 목록 표에서 고를 수 있는 칸(2026-12-07 사용자: "이슈 목록 데이블 헤더 기본 표시 헤더랑 추가, 제거 할수 있는 헤더 관리하자 담당자, 관리자, 는
 * 추가 옵션으로 기본이 아닌 하지만 설정하면 로컬스토리지에 정보 가지고 있어서 표시되어야해", 일감 #779).
 *
 * <p>번호 · 제목은 늘 보이므로 여기에 없다. 칸의 차례는 이 목록의 차례로 고정이다(고르는 것은 보이는지 · 아닌지만). 프로젝트 칸은
 * 워크스페이스 목록에만 있다. 고른 칸은 브라우저 저장소에 하나로 남아 프로젝트 목록과 워크스페이스 목록이 같이 쓴다.
 */
export const issueColumnKeys = [
  'project',
  'type',
  'status',
  'priority',
  'assignee',
  'manager',
  'dueDate',
  'startDate',
  'plannedEndDate',
  'completedOn',
  'estimatedHours',
  'spentHours',
  'updatedAt',
] as const;

export type IssueColumnKey = (typeof issueColumnKeys)[number];

/** 처음 보이는 칸 — 담당자 · 관리자 · 시작일 · 완료일 · 공수는 골라서 더한다 */
export const defaultIssueColumns: readonly IssueColumnKey[] = ['project', 'type', 'status', 'priority', 'dueDate', 'plannedEndDate', 'updatedAt'];

function isColumnKey(value: unknown): value is IssueColumnKey {
  return typeof value === 'string' && (issueColumnKeys as readonly string[]).includes(value);
}

/** 정해진 차례로 맞춘다(겹친 것 · 모르는 것은 버린다) */
function inOrder(keys: Iterable<IssueColumnKey>): IssueColumnKey[] {
  const set = new Set(keys);
  return issueColumnKeys.filter((key) => set.has(key));
}

/**
 * 저장한 값을 읽는다 — JSON 배열(보이는 칸 key). 없거나 깨졌으면 기본 칸, 모르는 key 는 버린다(옛 · 손으로 고친 값도 목록이 깨지지 않게).
 * 빈 배열은 "번호 · 제목만" 이라는 고른 값이다.
 */
export function parseIssueColumns(raw: string | null): IssueColumnKey[] {
  if (raw === null) {
    return [...defaultIssueColumns];
  }
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? inOrder(value.filter(isColumnKey)) : [...defaultIssueColumns];
  } catch {
    return [...defaultIssueColumns];
  }
}

/** 한 칸을 켜거나 끈다 */
export function toggleIssueColumn(current: readonly IssueColumnKey[], key: IssueColumnKey): IssueColumnKey[] {
  return current.includes(key) ? current.filter((k) => k !== key) : inOrder([...current, key]);
}

export function isDefaultIssueColumns(current: readonly IssueColumnKey[]): boolean {
  return current.length === defaultIssueColumns.length && defaultIssueColumns.every((key) => current.includes(key));
}

/**
 * 보이는 칸과 바꾸는 함수 — 바꾸면 곧 저장한다. 다른 탭에서 바꾼 것도 따라간다(storage 사건).
 * 기본으로 되돌리면 저장한 값을 지운다(나중에 기본 칸이 바뀌면 그것을 따른다).
 */
export function useIssueColumns() {
  const [columns, setColumns] = useState<IssueColumnKey[]>(() => parseIssueColumns(readSetting(storageKeys.issueColumns)));

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKeys.issueColumns) {
        setColumns(parseIssueColumns(readSetting(storageKeys.issueColumns)));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggle = useCallback(
    (key: IssueColumnKey) => {
      const next = toggleIssueColumn(columns, key);
      writeSetting(storageKeys.issueColumns, JSON.stringify(next));
      setColumns(next);
    },
    [columns],
  );

  const reset = useCallback(() => {
    removeSetting(storageKeys.issueColumns);
    setColumns([...defaultIssueColumns]);
  }, []);

  return { columns, toggle, reset };
}
