import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '@/shared/i18n/i18n';
import { WorkspaceProvider } from '@/features/workspace/workspace-context';
import { projectApi } from '@/shared/api/endpoints';
import type * as Endpoints from '@/shared/api/endpoints';
import type { ProjectSummary, WorkspaceDetail } from '@/shared/api/types';
import { AppearanceProvider } from '@/theme/AppearanceProvider';

import { ProjectSwitcher } from './ProjectSwitcher';

/** 프로젝트 홈 위치 줄의 프로젝트 고르기 (일감 #1097) — 이름 · key 로 찾고, 고르면 그 프로젝트의 지금 탭으로 */
vi.mock('@/shared/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof Endpoints>();
  return { ...actual, projectApi: { ...actual.projectApi, list: vi.fn() } };
});

const projects = [
  { key: 'echo', name: '에코월드' },
  { key: 'web', name: '웹 서비스' },
  { key: 'wiki', name: 'moai-knowledge' },
] as unknown as ProjectSummary[];

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ws = { slug: 'a', name: '회사 A', myPermissions: ['workspace.read'], myRoles: [], kind: 'TEAM' } as unknown as WorkspaceDetail;
  render(
    <AppearanceProvider>
      <QueryClientProvider client={client}>
        <WorkspaceProvider workspace={ws}>
          <MemoryRouter initialEntries={[url]}>
            <Routes>
              <Route path="*" element={<ProjectSwitcher project={{ key: 'echo', name: '에코월드' }} />} />
            </Routes>
            <Where />
          </MemoryRouter>
        </WorkspaceProvider>
      </QueryClientProvider>
    </AppearanceProvider>,
  );
}

describe('프로젝트 고르기', () => {
  beforeEach(() => {
    vi.mocked(projectApi.list).mockResolvedValue(projects);
  });

  it('이름 · key 로 찾고, 고르면 그 프로젝트의 지금 탭으로 — 다른 조건은 가져가지 않는다', async () => {
    renderAt('/w/a/projects/echo?view=board&status=NEW');
    fireEvent.click(screen.getByRole('button', { name: /에코월드/ }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getAllByRole('option')).toHaveLength(3);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'wiki' } });
    const only = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(only).toHaveLength(1);
    expect(only[0]).toHaveTextContent('moai-knowledge');

    fireEvent.click(only[0]!);
    expect(screen.getByTestId('where')).toHaveTextContent('/w/a/projects/wiki?view=board');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('팀 사무실(기본 탭)에서는 view 없이, 지금 프로젝트를 고르면 그대로', async () => {
    renderAt('/w/a/projects/echo');
    fireEvent.click(screen.getByRole('button', { name: /에코월드/ }));
    fireEvent.click(await screen.findByRole('option', { name: /에코월드/ }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/w\/a\/projects\/echo$/);
    // 창이 닫히는 움직임이 끝난 뒤 다시 연다
    await waitFor(() => expect(screen.queryByRole('presentation')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /에코월드/ }));
    fireEvent.click(await screen.findByRole('option', { name: /웹 서비스/ }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/w\/a\/projects\/web$/);
  });
});
