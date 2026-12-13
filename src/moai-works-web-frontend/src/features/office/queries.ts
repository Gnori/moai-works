import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useProjectsQuery } from '@/features/project/queries';
import { projectApi, workspaceApi } from '@/shared/api/endpoints';

import { themesOf } from './office-art';

/** 회사 빌리지 · 팀 사무실의 서버 상태 키 (일감 #1058) */
export const officeKeys = {
  village: (slug: string) => ['village', slug] as const,
  office: (slug: string, key: string) => ['project-office', slug, key] as const,
};

/** 회사 빌리지 — 1분마다 다시(에이전트가 일하는 대로 불이 켜지고 꺼진다) */
export function useVillageQuery(slug: string) {
  return useQuery({
    queryKey: officeKeys.village(slug),
    queryFn: () => workspaceApi.village(slug),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** 팀 사무실 하나 */
export function useOfficeQuery(slug: string, key: string) {
  return useQuery({
    queryKey: officeKeys.office(slug, key),
    queryFn: () => projectApi.office(slug, key),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** 프로젝트 key → 테마 — 빌리지 · 팀 사무실이 같은 프로젝트 목록(사이드바와 같은 질의)으로 나눈다 */
export function useOfficeThemes(slug: string) {
  const projects = useProjectsQuery(slug);
  const keys = (projects.data ?? []).map((p) => p.key).join(',');
  return useMemo(() => themesOf(keys ? keys.split(',') : []), [keys]);
}
