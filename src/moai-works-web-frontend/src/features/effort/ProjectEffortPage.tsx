import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router';

import { projectEffortPath } from '@/app/routes';
import { useProject } from '@/features/project/project-context';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { PageHeader } from '@/shared/ui/PageHeader';

import { EffortReport } from './EffortReport';

/** 프로젝트 하나의 공수 집계 — 워크스페이스 공수 집계와 같은 부품을 이 프로젝트로 정해 그린다(기본 기준은 일감별) */
export function ProjectEffortPage() {
  const { t } = useTranslation('effort');
  const project = useProject();
  return (
    <>
      <PageHeader eyebrow={project.name} title={t('title')} description={t('projectDescription')} />
      <EffortReport projectKey={project.key} />
    </>
  );
}

/** 예전 주소(projects/:projectKey/effort) — 프로젝트 홈의 「공수」 탭으로 돌린다(일감 #1076). 조건(?range= …)은 그대로 */
export function ProjectEffortRedirect() {
  const { workspace } = useWorkspace();
  const project = useProject();
  const [params] = useSearchParams();
  const search = params.toString();
  return <Navigate to={projectEffortPath(workspace.slug, project.key, search || undefined)} replace />;
}
