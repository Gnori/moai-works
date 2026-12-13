import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { projectPath } from '@/app/routes';
import { useCan } from '@/features/auth/access';
import type { ProjectSummary } from '@/shared/api/types';
import { date } from '@/shared/lib/format';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/States';

import { ProjectVisibilityChip } from './ProjectCards';
import { useProjectsQuery } from './queries';
import { useProjectActions } from './use-project-actions';

/** 보관함 — 보관한 프로젝트를 복원하거나 지운다. 프로젝트를 관리할 수 있는 사람에게만 탭이 보인다. */
export function ArchivedProjects({ slug, onRemove }: { slug: string; onRemove: (project: ProjectSummary) => void }) {
  const { t } = useTranslation('workspace');
  const can = useCan();
  const actions = useProjectActions(slug);
  const all = useProjectsQuery(slug, true);

  if (all.isPending) {
    return <LoadingState />;
  }
  if (all.isError) {
    return <ErrorState error={all.error} onRetry={() => all.refetch()} />;
  }
  const archived = all.data.filter((p) => p.status === 'ARCHIVED');
  if (archived.length === 0) {
    return <EmptyState icon={<Inventory2Rounded />} title={t('projects.archivedEmptyTitle')} description={t('projects.archivedEmptyBody')} />;
  }
  return (
    <Stack divider={<Divider />}>
      {archived.map((project) => (
        <Stack
          key={project.id}
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ px: 2.5, py: 2, alignItems: { xs: 'flex-start', sm: 'center' } }}
        >
          <Box sx={{ minWidth: 0, flex: 1, width: '100%' }}>
            <Link component={RouterLink} to={projectPath(slug, project.key)} underline="hover" variant="subtitle2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {project.name}
            </Link>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 0.5, alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: 'monospace' }}>
                {project.key}
              </Typography>
              <ProjectVisibilityChip visibility={project.visibility} />
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {t('projects.archivedOn', { date: date(project.updatedAt) })}
              </Typography>
            </Stack>
          </Box>
          {can('project.delete') && (
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
              <Button variant="outlined" onClick={() => actions.restore(project)} disabled={actions.busy}>
                {t('projects.home.restore')}
              </Button>
              <Button color="error" onClick={() => onRemove(project)}>
                {t('projects.home.delete')}
              </Button>
            </Stack>
          )}
        </Stack>
      ))}
    </Stack>
  );
}
