import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { toast } from 'sonner';

import { refreshIssues } from '@/features/issue/queries';
import { issueApi } from '@/shared/api/endpoints';
import { errorMessage } from '@/shared/api/http';
import type { IssueLinkType, IssuePatch } from '@/shared/api/types';

/**
 * WBS · 칸반에서 끌어 놓은 것을 저장한다 — 일감 고치기 · 연결 걸기 · 풀기는 보기 화면과 같은 API(같은 판정 · 이력 · 알림).
 * 저장한 뒤 이 워크스페이스의 일감을 다시 읽고(목록 · 보기 · 이 화면), 그때까지 busy 다. 막히면(겹침 · 날짜 순서 · 권한 …) 서버의 문장을 알린다.
 * 끝나면 true(저장됨) · false(막힘)를 돌려준다.
 */
export function usePlanActions(slug: string) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (work: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      try {
        await work();
        await refreshIssues(queryClient, slug);
        return true;
      } catch (e) {
        toast.error(errorMessage(e));
        await refreshIssues(queryClient, slug);   // 겹쳤으면 새 판을 받아 다시 끌 수 있게
        return false;
      } finally {
        setBusy(false);
      }
    },
    [queryClient, slug],
  );

  return {
    busy,
    update: useCallback((number: number, patch: IssuePatch) => run(() => issueApi.update(slug, number, patch)), [run, slug]),
    link: useCallback(
      (source: number, target: number, type: IssueLinkType) => run(() => issueApi.link(slug, source, target, type)),
      [run, slug],
    ),
    unlink: useCallback((number: number, linkId: string) => run(() => issueApi.unlink(slug, number, linkId)), [run, slug]),
  };
}
