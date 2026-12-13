import { projectPath, villagePath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { PathTitle, type PathItem } from '@/shared/ui/PathTitle';

import { useProject } from './project-context';

/**
 * 프로젝트 위치 줄 「워크스페이스 › 프로젝트」 — 워크스페이스는 오피스 빌리지로, 프로젝트는 그 프로젝트 홈(팀 사무실)으로 간다(일감 #1077).
 * heading 이면 프로젝트 홈의 머리(프로젝트 이름이 h1), 아니면 일감 보기 위의 작은 줄.
 */
export function ProjectCrumbs({ project, here = false, heading = false }: { project: { key: string; name: string }; here?: boolean; heading?: boolean }) {
  const { workspace } = useWorkspace();
  const items: PathItem[] = [
    { label: workspace.name, to: villagePath(workspace.slug) },
    { label: project.name, to: projectPath(workspace.slug, project.key) },
  ];
  return <PathTitle items={items} heading={heading} current={here} />;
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
