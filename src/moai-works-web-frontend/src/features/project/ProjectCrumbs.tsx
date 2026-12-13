import NavigateNextRounded from '@mui/icons-material/NavigateNextRounded';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { projectPath, villagePath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';

/**
 * 프로젝트 화면의 위치 줄 — 「워크스페이스 이름 › 프로젝트 이름」. 워크스페이스는 오피스 빌리지로, 프로젝트는 그 프로젝트 홈(팀 사무실)으로 간다
 * (일감 #1077 — 사용자: 「워크스페이스명 > 프로젝트명 으로 하고 클릭하면 이동해얒? 워크스페이즈 명 클릭하별 빌리지로」).
 * 프로젝트 홈의 머리 위 글씨와 프로젝트 안쪽 화면(멤버 · 모듈 · 일감 템플릿 · 일감 보기) 위 줄이 같이 쓴다. here 면 프로젝트가 지금 화면(aria-current).
 */
export function ProjectCrumbs({ project, here = false }: { project: { key: string; name: string }; here?: boolean }) {
  const { t } = useTranslation('workspace');
  const { workspace } = useWorkspace();
  const crumb = { color: 'text.secondary', fontWeight: 600, '&:hover': { color: 'primary.main' } } as const;
  return (
    <Breadcrumbs
      aria-label={t('projects.crumbs')}
      separator={<NavigateNextRounded sx={{ fontSize: 16 }} />}
      sx={{ fontSize: 13, minWidth: 0, '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' }, '& .MuiBreadcrumbs-li': { minWidth: 0 } }}
    >
      <Link component={RouterLink} to={villagePath(workspace.slug)} underline="hover" noWrap sx={{ ...crumb, display: 'block', maxWidth: { xs: 140, sm: 280 } }}>
        {workspace.name}
      </Link>
      <Link
        component={RouterLink}
        to={projectPath(workspace.slug, project.key)}
        underline="hover"
        noWrap
        aria-current={here ? 'page' : undefined}
        sx={{ ...crumb, display: 'block', maxWidth: { xs: 200, sm: 420 }, color: here ? 'text.primary' : 'text.secondary' }}
      >
        {project.name}
      </Link>
    </Breadcrumbs>
  );
}
