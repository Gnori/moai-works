import AddRounded from '@mui/icons-material/AddRounded';
import ArticleRounded from '@mui/icons-material/ArticleRounded';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import FormatListBulletedRounded from '@mui/icons-material/FormatListBulletedRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import SearchOffRounded from '@mui/icons-material/SearchOffRounded';
import TimerRounded from '@mui/icons-material/TimerRounded';
import ViewModuleRounded from '@mui/icons-material/ViewModuleRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, Outlet, useMatch, useParams } from 'react-router';

import {
  newIssuePath,
  projectEffortPath,
  projectMembersPath,
  projectModulesPath,
  projectPath,
  projectsPath,
  projectTemplatesPath,
} from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { isApiError } from '@/shared/api/http';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/States';
import { HoverTip } from '@/shared/ui/HoverTip';

import { ProjectProvider } from './project-context';
import { projectCan, useProjectQuery } from './queries';

type Section = 'issues' | 'members' | 'templates' | 'modules' | 'effort';

/**
 * 프로젝트 화면의 틀 — 주소의 프로젝트(projects/:projectKey)로 {@link ProjectFrame} 을 그린다.
 */
export function ProjectLayout() {
  const { projectKey } = useParams();
  return <ProjectFrame projectKey={projectKey} />;
}

/**
 * 프로젝트 틀 — 프로젝트를 읽어(독자가 아니면 서버가 404) 문맥으로 내려주고, 프로젝트 메뉴(일감 · 멤버 · 공수 · 일감 템플릿 · 모듈 · 새 일감)를 본문 위 한 줄로 둔다.
 * 프로젝트 화면(projects/:projectKey 아래)과 일감 화면(issues/:number 아래 — 일감의 지금 프로젝트로, IssueLayout)이 같이 쓴다.
 * 메뉴를 본문 곁의 한 열로 두지 않는다 — 일감 보기의 가운데(제목 · 내용 · 댓글 · 첨부)가 가장 중요한 정보라 가로 폭을 그쪽에 준다
 * (2026-11-23 사용자: "컨텐츠 화면이 너무 비좁아. 숨길 건 숨기고 보일 건 보이고 가운데 이 부분이 넓게 잘 나와야지").
 * 프로젝트 첫 화면은 큰 제목에 이름 · 새 일감 단추가 있어서 한 줄 메뉴에는 탭만 둔다. 쓰는 화면(새 일감 · 고치기)에는 메뉴를 두지 않는다.
 */
export function ProjectFrame({ projectKey }: { projectKey: string | undefined }) {
  const { t } = useTranslation('workspace');
  const { workspace } = useWorkspace();
  const query = useProjectQuery(workspace.slug, projectKey);

  const base = '/w/:slug/projects/:projectKey';
  const editing = useMatch('/w/:slug/issues/:number/edit');
  const creating = useMatch(`${base}/issues/new`);
  const members = useMatch(`${base}/members`);
  const templates = useMatch(`${base}/templates`);
  const modulesPage = useMatch(`${base}/modules`);
  const effort = useMatch(`${base}/effort`);
  const home = useMatch(base);

  if (query.isPending) {
    return <LoadingState />;
  }
  if (query.isError) {
    if (isApiError(query.error) && query.error.status === 404) {
      return (
        <EmptyState
          icon={<SearchOffRounded />}
          title={t('projects.home.notFoundTitle')}
          description={t('projects.home.notFoundBody')}
          action={
            <Button component={RouterLink} to={projectsPath(workspace.slug)} variant="outlined" startIcon={<ArrowBackRounded />}>
              {t('projects.home.backToList')}
            </Button>
          }
        />
      );
    }
    return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  }

  const project = query.data;
  const section: Section = members ? 'members' : templates ? 'templates' : modulesPage ? 'modules' : effort ? 'effort' : 'issues';
  const writing = !!editing || !!creating;
  const onHome = !!home;

  return (
    <ProjectProvider project={project}>
      {!writing && (
        <Stack
          component="nav"
          aria-label={t('projects.nav.label')}
          direction="row"
          spacing={0.5}
          useFlexGap
          sx={{ mb: 2, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}
        >
          {!onHome && (
            <>
              <HoverTip title={project.name}>
                <Typography
                  component={RouterLink}
                  to={projectPath(workspace.slug, project.key)}
                  variant="subtitle2"
                  noWrap
                  sx={{ maxWidth: { xs: 200, sm: 320 }, color: 'text.primary', textDecoration: 'none', fontWeight: 700, '&:hover': { color: 'primary.main' } }}
                >
                  {project.name}
                </Typography>
              </HoverTip>
              <Divider orientation="vertical" flexItem sx={{ mx: 0.75, my: 0.5 }} />
            </>
          )}
          <InlineLink to={projectPath(workspace.slug, project.key)} active={section === 'issues'} icon={<FormatListBulletedRounded />}>
            {t('projects.nav.issues')}
          </InlineLink>
          <InlineLink to={projectMembersPath(workspace.slug, project.key)} active={section === 'members'} icon={<GroupsRounded />}>
            {t('projects.nav.members')}
          </InlineLink>
          {/* 공수 집계 — 독자 누구나(이 프로젝트의 작업 시간 기록) */}
          <InlineLink to={projectEffortPath(workspace.slug, project.key)} active={section === 'effort'} icon={<TimerRounded />}>
            {t('projects.nav.effort')}
          </InlineLink>
          {/* 일감 템플릿 — 덮어쓸 수 있는 사람(project.manage)에게만 메뉴를 보인다. 보기는 주소로 누구나 */}
          {(projectCan(project, 'project.manage') || section === 'templates') && (
            <InlineLink to={projectTemplatesPath(workspace.slug, project.key)} active={section === 'templates'} icon={<ArticleRounded />}>
              {t('projects.nav.templates')}
            </InlineLink>
          )}
          {/* 모듈 — 관리할 수 있는 사람(project.manage)에게만 메뉴를 보인다. 보기는 주소로 누구나(일감 템플릿과 같다) */}
          {(projectCan(project, 'project.manage') || section === 'modules') && (
            <InlineLink to={projectModulesPath(workspace.slug, project.key)} active={section === 'modules'} icon={<ViewModuleRounded />}>
              {t('projects.nav.modules')}
            </InlineLink>
          )}
          {!onHome && project.myActions.includes('createIssue') && (
            <Tooltip title={t('projects.nav.newIssue')}>
              <IconButton size="small" component={RouterLink} to={newIssuePath(workspace.slug, project.key)} aria-label={t('projects.nav.newIssue')} sx={{ ml: 'auto' }}>
                <AddRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      )}
      {/* 화면 코드를 받는 동안 메뉴는 그대로 둔다 */}
      <Box sx={{ minWidth: 0 }}>
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </Box>
    </ProjectProvider>
  );
}

/** 본문 위 한 줄 메뉴의 항목 — 지금 화면은 주 색과 aria-current 로 알린다(색만으로 전하지 않는다) */
function InlineLink({ to, active, icon, children }: { to: string; active: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <Button
      size="small"
      color="inherit"
      component={RouterLink}
      to={to}
      startIcon={icon}
      aria-current={active ? 'page' : undefined}
      sx={{ color: active ? 'primary.main' : 'text.secondary', bgcolor: active ? 'action.selected' : undefined, fontWeight: active ? 700 : 600 }}
    >
      {children}
    </Button>
  );
}
