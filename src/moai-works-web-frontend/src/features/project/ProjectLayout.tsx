import AddRounded from '@mui/icons-material/AddRounded';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import SearchOffRounded from '@mui/icons-material/SearchOffRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, Outlet, useMatch, useParams } from 'react-router';

import { newIssuePath, projectPath, villagePath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { isApiError } from '@/shared/api/http';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/States';
import { HoverTip } from '@/shared/ui/HoverTip';

import { ProjectProvider } from './project-context';
import { useProjectQuery } from './queries';

/**
 * 프로젝트 화면의 틀 — 주소의 프로젝트(projects/:projectKey)로 {@link ProjectFrame} 을 그린다.
 */
export function ProjectLayout() {
  const { projectKey } = useParams();
  return <ProjectFrame projectKey={projectKey} />;
}

/**
 * 프로젝트 틀 — 프로젝트를 읽어(독자가 아니면 서버가 404) 문맥으로 내려준다. 프로젝트 첫 화면이 아니면 본문 위에 「← 프로젝트 이름」 한 줄(일감 보기면 새 일감 단추도).
 * 2026-12-13 일감 #1076 전에는 메뉴(일감 · 멤버 · 공수 · 일감 템플릿 · 모듈)를 이 한 줄에 두었다 — 지금은 첫 화면의 탭(팀 사무실 · 일감 · WBS · 칸반 보드 · 공수)과
 * 「관리」 단추(멤버 · 모듈 · 일감 템플릿 · 설정 · 보관)에 있다(사용자 「여기 상단 메뉴 정리좀 하고」).
 * 프로젝트 화면(projects/:projectKey 아래)과 일감 화면(issues/:number 아래 — 일감의 지금 프로젝트로, IssueLayout)이 같이 쓴다.
 * 메뉴를 본문 곁의 한 열로 두지 않는다 — 일감 보기의 가운데(제목 · 내용 · 댓글 · 첨부)가 가장 중요한 정보라 가로 폭을 그쪽에 준다
 * (2026-11-23 사용자: "컨텐츠 화면이 너무 비좁아. 숨길 건 숨기고 보일 건 보이고 가운데 이 부분이 넓게 잘 나와야지").
 * 쓰는 화면(새 일감 · 고치기)에는 그 줄도 두지 않는다.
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
            <Button component={RouterLink} to={villagePath(workspace.slug)} variant="outlined" startIcon={<ArrowBackRounded />}>
              {t('projects.home.backToList')}
            </Button>
          }
        />
      );
    }
    return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  }

  const project = query.data;
  const writing = !!editing || !!creating;
  const onHome = !!home;

  return (
    <ProjectProvider project={project}>
      {!writing && !onHome && (
        // 프로젝트 첫 화면이 아니면(멤버 · 모듈 · 일감 템플릿 · 일감 보기) 프로젝트로 돌아가는 한 줄만 둔다 — 메뉴는 첫 화면의 탭과 「관리」에 있다(일감 #1076)
        <Stack component="nav" aria-label={t('projects.nav.label')} direction="row" spacing={0.5} sx={{ mb: 2, alignItems: 'center', minWidth: 0 }}>
          <HoverTip title={project.name}>
            <Button
              component={RouterLink}
              to={projectPath(workspace.slug, project.key)}
              size="small"
              color="inherit"
              startIcon={<ArrowBackRounded />}
              sx={{ minWidth: 0, maxWidth: { xs: 260, sm: 420 }, color: 'text.secondary', fontWeight: 700 }}
            >
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {project.name}
              </Box>
            </Button>
          </HoverTip>
          {!members && !templates && !modulesPage && project.myActions.includes('createIssue') && (
            <Tooltip title={t('projects.nav.newIssue')}>
              <IconButton size="small" component={RouterLink} to={newIssuePath(workspace.slug, project.key)} aria-label={t('projects.nav.newIssue')} sx={{ ml: 'auto' }}>
                <AddRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      )}
      {/* 화면 코드를 받는 동안 돌아가기 줄은 그대로 둔다 */}
      <Box sx={{ minWidth: 0 }}>
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </Box>
    </ProjectProvider>
  );
}
