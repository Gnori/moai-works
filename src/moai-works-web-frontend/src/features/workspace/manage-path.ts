import { useTranslation } from 'react-i18next';

import { villagePath } from '@/app/routes';
import type { PathItem } from '@/shared/ui/PathTitle';

import { useWorkspace } from './workspace-context';

/** 「관리」 묶음 화면의 머리 — 「워크스페이스 › 관리 › 화면」. 「관리」는 화면이 없어 글로만 (일감 #1079, 사용자 「패스 구조가 관리쪽에는 안맞잖아」) */
export function useManagePath(title: string): PathItem[] {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  return [{ label: workspace.name, to: villagePath(workspace.slug) }, { label: t('nav.manage') }, { label: title }];
}
