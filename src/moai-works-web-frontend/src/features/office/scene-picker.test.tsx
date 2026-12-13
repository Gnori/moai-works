import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '@/shared/i18n/i18n';
import { WorkspaceProvider } from '@/features/workspace/workspace-context';
import { projectApi, workspaceApi } from '@/shared/api/endpoints';
import type * as Endpoints from '@/shared/api/endpoints';
import type { ProjectDetail, ProjectSummary, WorkspaceDetail } from '@/shared/api/types';
import { AppearanceProvider } from '@/theme/AppearanceProvider';

import { OfficeThemeDialog, VillageGroundCard } from './ScenePicker';

/** 사무실 배경 · 빌리지 바탕 고르기 (일감 #1093) — 누르면 바로 저장, 고른 칸에 표시. 서버 호출만 가짜로 둔다 */
vi.mock('@/shared/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof Endpoints>();
  return {
    ...actual,
    projectApi: { ...actual.projectApi, list: vi.fn(), setOfficeTheme: vi.fn() },
    workspaceApi: { ...actual.workspaceApi, setVillageGround: vi.fn() },
  };
});

function Providers({ children, ground }: { children: ReactNode; ground?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ws = {
    slug: 'a',
    name: '회사 A',
    myPermissions: ['workspace.settings.manage'],
    myRoles: [],
    kind: 'TEAM',
    villageGround: ground,
  } as unknown as WorkspaceDetail;
  return (
    <AppearanceProvider>
      <QueryClientProvider client={client}>
        <WorkspaceProvider workspace={ws}>{children}</WorkspaceProvider>
      </QueryClientProvider>
    </AppearanceProvider>
  );
}

const projects = [
  { key: 'echo', name: '에코', officeTheme: 'hanok' },
  { key: 'web', name: '웹', officeTheme: null },
] as unknown as ProjectSummary[];

describe('사무실 배경 고르기', () => {
  beforeEach(() => {
    vi.mocked(projectApi.list).mockResolvedValue(projects);
    vi.mocked(projectApi.setOfficeTheme).mockResolvedValue({ key: 'echo', officeTheme: 'lab' } as unknown as ProjectDetail);
  });

  it('자동 + 8개, 고른 것에 표시 — 누르면 그 값으로 저장, 자동은 null', async () => {
    render(
      <Providers>
        <OfficeThemeDialog project={{ key: 'echo', officeTheme: 'hanok' }} onClose={() => {}} />
      </Providers>,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(9);
    expect(screen.getByRole('radio', { name: /^한옥/ })).toHaveAttribute('aria-checked', 'true');
    // 자동 칸은 이 프로젝트의 선택을 뺀 자동 테마를 보인다 — 한옥이 아니다
    await waitFor(() => expect(screen.getByRole('radio', { name: /^자동/ }).textContent).not.toContain('한옥'));

    fireEvent.click(screen.getByRole('radio', { name: /^테크 랩/ }));
    await waitFor(() => expect(projectApi.setOfficeTheme).toHaveBeenCalledWith('a', 'echo', 'lab'));
    await waitFor(() => expect(screen.getByRole('radio', { name: /^테크 랩/ })).toHaveAttribute('aria-checked', 'true'));

    fireEvent.click(screen.getByRole('radio', { name: /^자동/ }));
    await waitFor(() => expect(projectApi.setOfficeTheme).toHaveBeenLastCalledWith('a', 'echo', null));
  });
});

describe('빌리지 바탕 고르기', () => {
  beforeEach(() => {
    vi.mocked(workspaceApi.setVillageGround).mockResolvedValue({ slug: 'a', villageGround: 'winter' } as unknown as WorkspaceDetail);
  });

  it('바탕 4개, 비었으면 봄 잔디 — 봄 잔디를 고르면 비운다(null)', async () => {
    render(
      <Providers ground="winter">
        <VillageGroundCard />
      </Providers>,
    );
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('radio', { name: /눈 덮인 겨울/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: /봄 잔디/ }));
    await waitFor(() => expect(workspaceApi.setVillageGround).toHaveBeenCalledWith('a', null));
    fireEvent.click(screen.getByRole('radio', { name: /바닷가 항구/ }));
    await waitFor(() => expect(workspaceApi.setVillageGround).toHaveBeenLastCalledWith('a', 'harbor'));
  });
});
