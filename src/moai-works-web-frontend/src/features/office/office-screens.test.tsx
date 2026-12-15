import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '@/shared/i18n/i18n';
import { WorkspaceProvider } from '@/features/workspace/workspace-context';
import { issueApi, projectApi, workspaceApi } from '@/shared/api/endpoints';
import type * as Endpoints from '@/shared/api/endpoints';
import type { IssuePage, OfficeAgent, ProjectDetail, ProjectOffice, ProjectSummary, Village, WorkspaceDetail } from '@/shared/api/types';
import { ConfirmProvider } from '@/shared/ui/ConfirmDialog';
import { AppearanceProvider } from '@/theme/AppearanceProvider';

import { TeamOffice } from './TeamOffice';
import { LegacyVillageRedirect, OfficeVillagePage } from './VillagePage';

/**
 * 회사 빌리지 · 팀 사무실 화면 (일감 #1058) — 받은 숫자를 그림 위에 보이고, 건물 · 캐릭터를 누르면 그 사무실 · 자리 패널. 서버 호출만 가짜로 둔다.
 */
vi.mock('@/shared/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof Endpoints>();
  return {
    ...actual,
    projectApi: { ...actual.projectApi, office: vi.fn(), list: vi.fn() },
    workspaceApi: { ...actual.workspaceApi, village: vi.fn() },
    issueApi: {
      ...actual.issueApi,
      list: vi.fn(),
      types: vi.fn().mockResolvedValue([
        { key: 'feature', name: '새기능', description: null, active: true },
        { key: 'research', name: '기술조사', description: null, active: true },
      ]),
    },
  };
});

vi.mock('@/features/auth/session', () => ({
  useMe: () => ({ id: 'aaaaaaaa-0000-0000-0000-000000000001', username: 'kim', displayName: '김철수' }),
}));

const KIM = 'aaaaaaaa-0000-0000-0000-000000000001';

function workspace(permissions: string[] = ['workspace.read']): WorkspaceDetail {
  return { slug: 'a', name: '회사 A', myPermissions: permissions, myRoles: [], kind: 'TEAM' } as unknown as WorkspaceDetail;
}

const project = { key: 'echo', name: '에코월드' } as unknown as ProjectDetail;

function agent(name: string, over: Partial<OfficeAgent> = {}): OfficeAgent {
  return { name, active: true, mood: 'WORKING', open: 1, overdue: 0, sharePercent: 10, loadRatio: 1, done7d: 0, hours7d: 0, ...over };
}

const office: ProjectOffice = {
  project: 'echo',
  name: '에코월드',
  today: '2026-12-13',
  openIssues: 12,
  overdueIssues: 2,
  reviewWaiting: 1,
  unassignedOpen: 0,
  averageOpen: 3,
  overloaded: 'echomind-world',
  overloadedShare: 66,
  agents: [
    agent('echomind-world', {
      mood: 'OVERLOADED',
      open: 8,
      sharePercent: 66,
      loadRatio: 2.7,
      overdue: 2,
      openByStatus: { IN_PROGRESS: 2, NEW: 6 },
      now: { number: 31, title: '존 경계 동기화', status: 'IN_PROGRESS', priority: 'HIGH', overdue: false },
      next: [{ number: 31, title: '존 경계 동기화', status: 'IN_PROGRESS', priority: 'HIGH', overdue: false }],
      modules: [{ key: 'world', name: 'world', open: 5 }],
      doneByDay: [1, 0, 2, 0, 0, 3, 1],
      done7d: 7,
    }),
    agent('echomind-web', { open: 3, sharePercent: 25, modules: [{ key: 'world', name: 'world', open: 1 }], done7d: 9 }),
    agent('echomind-app', {
      mood: 'BLOCKED',
      open: 2,
      sharePercent: 8,
      openByStatus: { ON_HOLD: 1, REVIEW: 1 },
      waitCounts: { HOLD: 1, REVIEW: 1 },
      waits: [
        { kind: 'HOLD', number: 40, title: '로그인 화면', status: 'ON_HOLD', note: '디자인 결정을 기다린다', since: '2026-12-12T01:00:00Z' },
        {
          kind: 'REVIEW',
          number: 41,
          title: '결제 연동',
          status: 'REVIEW',
          note: '결과 확인 부탁',
          waitingOn: { id: KIM, username: 'kim', displayName: '김민준' },
        },
      ],
    }),
  ],
  humans: [
    {
      person: { id: KIM, username: 'kim', displayName: '김민준' },
      roles: ['project-admin'],
      managing: 12,
      assigned: 0,
      requirementReview: 1,
      resultReview: 0,
      agentsOwned: 3,
    },
  ],
  modules: [
    {
      key: 'world',
      name: 'world',
      open: 6,
      byAgent: { 'echomind-world': 5, 'echomind-web': 1 },
      byAgentStatus: { 'echomind-world': { NEW: 3, IN_PROGRESS: 2 }, 'echomind-web': { NEW: 1 } },
      byAgentType: { 'echomind-world': { feature: 4, research: 1 }, 'echomind-web': { bug: 1 } },
    },
  ],
  idleModules: 2,
};

const village: Village = {
  workspace: 'a',
  name: '회사 A',
  canCreateProject: true,
  teams: [
    {
      key: 'echo',
      name: '에코월드',
      openIssues: 12,
      overdueIssues: 2,
      reviewWaitingForMe: 1,
      agentCount: 3,
      workingAgents: 2,
      overloaded: 'echomind-world',
      overloadedShare: 66,
      agents: [{ name: 'echomind-world', mood: 'OVERLOADED', open: 8 }],
      humans: [{ id: KIM, username: 'kim', displayName: '김민준' }],
    },
    { key: 'quiet', name: '조용한 팀', openIssues: 0, overdueIssues: 0, reviewWaitingForMe: 0, agentCount: 1, workingAgents: 0, overloadedShare: 0 },
  ],
};

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

function Providers({ children, path, permissions }: { children: ReactNode; path: string; permissions?: string[] }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <AppearanceProvider>
      <QueryClientProvider client={client}>
        <WorkspaceProvider workspace={workspace(permissions)}>
          <ConfirmProvider>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route
                  path="*"
                  element={
                    <>
                      {children}
                      <Where />
                    </>
                  }
                />
              </Routes>
            </MemoryRouter>
          </ConfirmProvider>
        </WorkspaceProvider>
      </QueryClientProvider>
    </AppearanceProvider>
  );
}

beforeEach(() => {
  vi.mocked(projectApi.office).mockResolvedValue(office);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(workspaceApi.village).mockResolvedValue(village);
  vi.mocked(issueApi.list).mockResolvedValue({
    items: [{ number: 31, title: '존 경계 동기화', status: 'IN_PROGRESS', overdue: false, agentSession: 'echomind-world' }],
    total: 1,
    page: 0,
    size: 20,
    totalPages: 1,
  } as unknown as IssuePage);
});

describe('오피스 빌리지 (일감 #1058 · #1073)', () => {
  const creator = ['workspace.read', 'project.create'];

  it('팀마다 건물 — 쏠림 말풍선 · 빈 터, 누르면 그 팀 사무실 탭으로 간다', async () => {
    render(
      <Providers path="/w/a" permissions={creator}>
        <OfficeVillagePage />
      </Providers>,
    );
    expect(await screen.findByRole('heading', { name: '회사 A' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '빌리지', selected: true })).toBeInTheDocument();
    expect(screen.getByText('쏠림 66%')).toBeInTheDocument();
    expect(screen.getByText('+ 새 팀')).toBeInTheDocument();
    expect(screen.getByText('나에게 확인 대기')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /에코월드 사무실로 들어가기/ }));
    expect(screen.getByTestId('where').textContent).toBe('/w/a/projects/echo');
  });

  it('빈 터 「+ 새 팀」은 다른 화면으로 가지 않고 만들기 창 — 만들 수 없는 사람에게는 빈 터도 단추도 없다', async () => {
    const { unmount } = render(
      <Providers path="/w/a" permissions={creator}>
        <OfficeVillagePage />
      </Providers>,
    );
    fireEvent.click(await screen.findByText('+ 새 팀'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent).toBe('/w/a');
    unmount();

    render(
      <Providers path="/w/a">
        <OfficeVillagePage />
      </Providers>,
    );
    expect(await screen.findByRole('heading', { name: '회사 A' })).toBeInTheDocument();
    expect(screen.queryByText('+ 새 팀')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '새 프로젝트' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '보관함' })).not.toBeInTheDocument();
  });

  it('보기는 주소에 — 빌리지 · 공수 집계 · 보관함(관리하는 사람에게만), 회사 카드는 회사 정보 · 내 역할 창', async () => {
    render(
      <Providers path="/w/a" permissions={['workspace.read', 'project.manage']}>
        <OfficeVillagePage />
      </Providers>,
    );
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['빌리지', '일감', '공수 집계', '보관함']);
    fireEvent.click(await screen.findByRole('button', { name: /회사 A — 회사 정보/ }));
    const info = await screen.findByRole('dialog');
    expect(within(info).getByRole('heading', { name: '내 역할과 할 수 있는 일' })).toBeInTheDocument();
    fireEvent.click(within(info).getByRole('button', { name: '닫기' }));
    fireEvent.click(await screen.findByRole('tab', { name: '보관함' }));
    expect(screen.getByTestId('where').textContent).toBe('/w/a?view=archived');
  });

  it('새 일감 단추 — 만들 수 있는 첫 프로젝트로, 일감 탭에서 프로젝트 하나로 걸렀으면 그 프로젝트로. 만들 수 있는 곳이 없으면 단추도 없다 (일감 #1083)', async () => {
    const p = (key: string, actions: string[]) => ({ key, name: key, myActions: actions }) as unknown as ProjectSummary;
    vi.mocked(projectApi.list).mockResolvedValue([p('ro', []), p('echo', ['createIssue']), p('web', ['createIssue'])]);
    const { unmount } = render(
      <Providers path="/w/a">
        <OfficeVillagePage />
      </Providers>,
    );
    expect((await screen.findAllByRole('link', { name: '새 일감' }))[0]).toHaveAttribute('href', '/w/a/projects/echo/issues/new');
    unmount();

    const second = render(
      <Providers path="/w/a?view=issues&project=web">
        <OfficeVillagePage />
      </Providers>,
    );
    expect((await screen.findAllByRole('link', { name: '새 일감' }))[0]).toHaveAttribute('href', '/w/a/projects/web/issues/new');
    second.unmount();

    vi.mocked(projectApi.list).mockResolvedValue([p('ro', [])]);
    render(
      <Providers path="/w/a">
        <OfficeVillagePage />
      </Providers>,
    );
    expect(await screen.findByRole('heading', { name: '회사 A' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '새 일감' })).not.toBeInTheDocument();
  });

  it('예전 주소 — /projects · /village 는 빌리지(?tab=archived 면 보관함), /effort 는 공수 집계 탭', () => {
    const cases: [string, string][] = [
      ['/w/a/projects', '/w/a'],
      ['/w/a/projects?tab=archived', '/w/a?view=archived'],
      ['/w/a/projects?new=1', '/w/a?new=1'],
      ['/w/a/village', '/w/a'],
      ['/w/a/effort?range=lastMonth', '/w/a?range=lastMonth&view=effort'],
      ['/w/a/issues?project=web', '/w/a?project=web&view=issues'],
    ];
    for (const [from, to] of cases) {
      const { unmount } = render(
        <Providers path={from}>
          <LegacyVillageRedirect />
        </Providers>,
      );
      expect(screen.getByTestId('where').textContent).toBe(to);
      unmount();
    }
  });
});

describe('팀 사무실', () => {
  it('에이전트 · 관리자를 앉히고, 누르면 그 자리 — 지금 일감 · 맡은 모듈 · 나눌 만한 동료', async () => {
    render(
      <Providers path="/w/a/projects/echo?view=office">
        <TeamOffice slug="a" project={project} />
      </Providers>,
    );
    expect(await screen.findByText('에이전트 3 · 관리자 1')).toBeInTheDocument();
    expect(screen.getByText('66%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^echomind-world — 쏠림/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('heading', { name: 'echomind-world' })).toBeInTheDocument();
    expect(within(sheet).getByText('존 경계 동기화')).toBeInTheDocument();
    expect(within(sheet).getByText(' · 평균의 2.7배', { exact: false })).toBeInTheDocument();
    expect(within(sheet).getByText('echomind-web')).toBeInTheDocument();
    // 다른 화면으로 가지 않고 그 자리에서 목록 창
    fireEvent.click(within(sheet).getByRole('button', { name: '8건 모두 보기' }));
    expect(await screen.findByRole('heading', { name: 'echomind-world — 열린 일감' })).toBeInTheDocument();
    expect(vi.mocked(issueApi.list).mock.calls[0]?.[2]).toMatchObject({ agentSession: 'echomind-world', sort: 'priority' });
    expect(screen.getByTestId('where').textContent).toBe('/w/a/projects/echo?view=office');
  });

  it('막힘 · 대기의 까닭 — 보류 까닭 · 기다리는 관리자, 캐릭터 이름표에도', async () => {
    render(
      <Providers path="/w/a/projects/echo?view=office">
        <TeamOffice slug="a" project={project} />
      </Providers>,
    );
    const app = await screen.findByRole('button', { name: /^echomind-app — 막힘/ });
    expect(app.getAttribute('aria-label')).toContain('보류 1 · 확인 대기 1');
    expect(app.getAttribute('aria-label')).toContain('김민준 의 확인을 기다림');
    fireEvent.click(app);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('heading', { name: '왜 막혔나' })).toBeInTheDocument();
    expect(within(sheet).getByText('까닭: 디자인 결정을 기다린다')).toBeInTheDocument();
    expect(within(sheet).getByText('확인할 것: 결과 확인 부탁')).toBeInTheDocument();
  });

  it('팀 리포트 — 쏠림 줄 · 모듈 × 에이전트 · 접어 둔 모듈', async () => {
    render(
      <Providers path="/w/a/projects/echo?view=office">
        <TeamOffice slug="a" project={project} />
      </Providers>,
    );
    fireEvent.click((await screen.findAllByRole('button', { name: /팀 리포트/ }))[0]!);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('echomind-world 에 66% (8건).')).toBeInTheDocument();
    expect(within(sheet).getByText('열린 일감이 없는 모듈 2개는 접어 둠')).toBeInTheDocument();

    // 표 머리는 짧은 이름 — 캐릭터에 올리면 에이전트 세션 전체 이름 툴팁 (일감 #1131)
    const head = within(sheet).getByRole('columnheader', { name: 'echomind-web' });
    fireEvent.mouseOver(head);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('echomind-web');
    fireEvent.mouseLeave(head);

    // 숫자 칸 — 상태별 · 유형별 수와 합계 (일감 #1132)
    fireEvent.mouseOver(within(sheet).getByText('5'));
    const tip = await screen.findByRole('tooltip', { name: /echomind-world/ });
    expect(tip).toHaveTextContent('world');
    expect(tip).toHaveTextContent(/등록\s*3/);
    expect(tip).toHaveTextContent(/진행\s*2/);
    expect(tip).toHaveTextContent(/새기능\s*4/);
    expect(tip).toHaveTextContent(/기술조사\s*1/);
    expect(tip).toHaveTextContent(/열린 일감\s*5/);
  });
});
