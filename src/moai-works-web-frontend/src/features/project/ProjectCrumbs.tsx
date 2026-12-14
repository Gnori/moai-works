import { projectPath, villagePath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { PathTitle, type PathItem } from '@/shared/ui/PathTitle';

import { useProject } from './project-context';
import { ProjectSwitcher } from './ProjectSwitcher';

/**
 * 일감 보기 위의 작은 위치 줄 「워크스페이스 › 프로젝트」 — 워크스페이스는 오피스 빌리지로, 프로젝트는 그 프로젝트 홈(팀 사무실)으로 간다(일감 #1077).
 * 프로젝트는 지금 화면이 아니다(aria-current 없음). 화면 머리는 PageHeader 의 path(아래 훅들)로 그린다.
 */
export function ProjectCrumbs({ project }: { project: { key: string; name: string } }) {
  const { workspace } = useWorkspace();
  const items: PathItem[] = [
    { label: workspace.name, to: villagePath(workspace.slug) },
    { label: project.name, to: projectPath(workspace.slug, project.key) },
  ];
  return <PathTitle items={items} current={false} />;
}

/**
 * 프로젝트 홈의 머리 — 「워크스페이스 › 프로젝트」, 프로젝트 이름이 h1 · 지금 화면 (PageHeader 의 path 로 — 위 맞춤이 같아진다, 일감 #1082).
 * 프로젝트 이름은 고르기 단추 — 다른 프로젝트의 같은 탭으로 간다(일감 #1097)
 */
export function useProjectHomePath(): PathItem[] {
  const { workspace } = useWorkspace();
  const project = useProject();
  return [
    { label: workspace.name, to: villagePath(workspace.slug) },
    { label: project.name, node: <ProjectSwitcher project={project} /> },
  ];
}

/** 프로젝트 안쪽 화면(멤버 · 모듈 · 일감 템플릿)의 머리 — 「워크스페이스 › 프로젝트 › 화면」 (일감 #1079) */
export function useProjectPath(title: string): PathItem[] {
  const { workspace } = useWorkspace();
  const project = useProject();
  return [
    { label: workspace.name, to: villagePath(workspace.slug) },
    { label: project.name, to: projectPath(workspace.slug, project.key) },
    { label: title },
  ];
}
