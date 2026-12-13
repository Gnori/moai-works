import AddRounded from '@mui/icons-material/AddRounded';
import ArticleRounded from '@mui/icons-material/ArticleRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import LockRounded from '@mui/icons-material/LockRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import WallpaperRounded from '@mui/icons-material/WallpaperRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import ViewModuleRounded from '@mui/icons-material/ViewModuleRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListSubheader from '@mui/material/ListSubheader';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router';

import { newIssuePath, projectMembersPath, projectModulesPath, projectTemplatesPath, villagePath } from '@/app/routes';
import { EffortReport } from '@/features/effort/EffortReport';
import { IssueList } from '@/features/issue/IssueList';
import { BoardView } from '@/features/issue/plan/BoardView';
import { WbsView } from '@/features/issue/plan/WbsView';
import { TeamOffice } from '@/features/office/TeamOffice';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { useLabels } from '@/shared/lib/labels';
import { PageHeader } from '@/shared/ui/PageHeader';

import { OfficeThemeDialog } from '@/features/office/ScenePicker';

import { useProjectHomePath } from './ProjectCrumbs';
import { ProjectDialog } from './ProjectDialog';
import { useProject } from './project-context';
import { projectViewOf, type ProjectView } from './project-views';
import { projectCan } from './queries';
import { RemoveProjectDialog } from './RemoveProjectDialog';
import { useProjectActions } from './use-project-actions';


/**
 * 프로젝트 하나의 홈 — 이름 · 읽을 수 있는 사람 · 설정 · 보관, 그리고 일감 목록(찾기 · 조건 · 정렬 · 쪽).
 * 단추는 서버가 준 이 프로젝트의 내 권한(myPermissions) · 할 수 있는 일(myActions)로 보인다(표시만 — 판정은 api).
 * 프로젝트는 틀(ProjectLayout)이 읽어 내려준다 — 독자가 아닌 프로젝트는 거기서 "찾을 수 없음"으로 끝난다.
 */
export function ProjectHomePage() {
  const { t } = useTranslation(['workspace', 'issue', 'office']);
  const { workspace } = useWorkspace();
  const project = useProject();
  const homePath = useProjectHomePath();
  const navigate = useNavigate();
  const actions = useProjectActions(workspace.slug);
  const [editing, setEditing] = useState(false);
  // 사무실 배경 고르기 창(일감 #1093)
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [manageAnchor, setManageAnchor] = useState<HTMLElement | null>(null);
  const labels = useLabels();
  const [params, setParams] = useSearchParams();
  const view = projectViewOf(params);
  /** 탭을 바꾸면 그 탭의 주소 조건만 남긴다 — 목록 조건 · WBS 단위 · 칸반 카드 크기가 서로 섞이지 않게 */
  const changeView = (next: ProjectView) => setParams(next === 'office' ? new URLSearchParams() : new URLSearchParams({ view: next }));

  const archived = project.status === 'ARCHIVED';
  const canCreate = project.myActions.includes('createIssue');
  const canManage = projectCan(project, 'project.manage');
  const canDelete = projectCan(project, 'project.delete');

  return (
    <>
      <PageHeader
        path={homePath}
        description={project.description ?? undefined}
        actions={
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {canCreate && (
              <Button component={RouterLink} to={newIssuePath(workspace.slug, project.key)} variant="contained" startIcon={<AddRounded />}>
                {t('issue:create.title')}
              </Button>
            )}
            <Button
              variant="outlined"
              startIcon={<TuneRounded />}
              endIcon={<ExpandMoreRounded />}
              onClick={(e) => setManageAnchor(e.currentTarget)}
              aria-haspopup="menu"
              aria-expanded={manageAnchor ? true : undefined}
              aria-controls={manageAnchor ? 'project-manage-menu' : undefined}
            >
              {t('projects.home.manage')}
            </Button>
          </Stack>
        }
      />
      {/* 관리 — 멤버(독자 누구나 본다) · 모듈 · 일감 템플릿(관리하는 사람에게만 메뉴) · 설정 · 보관. 공개 범위 · 주소 이름은 머리에 두지 않고 여기 맨 위에(사용자 「워크스페이스모두, 주소이름 이건 여기에 표시 해야해?」) */}
      <Menu
        id="project-manage-menu"
        anchorEl={manageAnchor}
        open={Boolean(manageAnchor)}
        onClose={() => setManageAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <ListSubheader sx={{ lineHeight: 1.5, py: 1, maxWidth: 300 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: 12 }}>
            {project.visibility === 'RESTRICTED' ? <LockRounded sx={{ fontSize: 14 }} /> : <GroupsRounded sx={{ fontSize: 14 }} />}
            {labels.projectVisibility(project.visibility)}
          </Box>
          <Box sx={{ fontFamily: 'monospace', fontSize: 12 }}>{t('projects.home.address', { key: project.key })}</Box>
        </ListSubheader>
        <MenuItem component={RouterLink} to={projectMembersPath(workspace.slug, project.key)} onClick={() => setManageAnchor(null)}>
          <ListItemIcon>
            <GroupsRounded fontSize="small" />
          </ListItemIcon>
          {t('projects.nav.members')}
        </MenuItem>
        {canManage && (
          <MenuItem component={RouterLink} to={projectModulesPath(workspace.slug, project.key)} onClick={() => setManageAnchor(null)}>
            <ListItemIcon>
              <ViewModuleRounded fontSize="small" />
            </ListItemIcon>
            {t('projects.nav.modules')}
          </MenuItem>
        )}
        {canManage && (
          <MenuItem component={RouterLink} to={projectTemplatesPath(workspace.slug, project.key)} onClick={() => setManageAnchor(null)}>
            <ListItemIcon>
              <ArticleRounded fontSize="small" />
            </ListItemIcon>
            {t('projects.nav.templates')}
          </MenuItem>
        )}
        {(canManage || (canDelete && !archived)) && <Divider />}
        {canManage && (
          <MenuItem
            onClick={() => {
              setManageAnchor(null);
              setPicking(true);
            }}
          >
            <ListItemIcon>
              <WallpaperRounded fontSize="small" />
            </ListItemIcon>
            {t('office:scene.manageTheme')}
          </MenuItem>
        )}
        {canManage && (
          <MenuItem
            onClick={() => {
              setManageAnchor(null);
              setEditing(true);
            }}
          >
            <ListItemIcon>
              <SettingsRounded fontSize="small" />
            </ListItemIcon>
            {t('projects.home.settings')}
          </MenuItem>
        )}
        {canDelete && !archived && (
          <MenuItem
            disabled={actions.busy}
            onClick={() => {
              setManageAnchor(null);
              void actions.archive(project);
            }}
          >
            <ListItemIcon>
              <Inventory2Rounded fontSize="small" />
            </ListItemIcon>
            {t('projects.home.archive')}
          </MenuItem>
        )}
      </Menu>
      {archived && (
        <Alert
          severity="warning"
          sx={{ mb: 2.5, alignItems: 'center' }}
          action={
            canDelete && (
              <Stack direction="row" spacing={1}>
                <Button color="inherit" size="small" onClick={() => actions.restore(project)} disabled={actions.busy}>
                  {t('projects.home.restore')}
                </Button>
                <Button color="error" size="small" onClick={() => setRemoving(true)}>
                  {t('projects.home.delete')}
                </Button>
              </Stack>
            )
          }
        >
          {t('projects.home.archivedBanner')}
        </Alert>
      )}
      <Tabs value={view} onChange={(_, next: ProjectView) => changeView(next)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="office" label={t('office:office.tab')} />
        <Tab value="list" label={t('issue:plan.tabs.list')} />
        <Tab value="wbs" label={t('issue:plan.tabs.wbs')} />
        <Tab value="board" label={t('issue:plan.tabs.board')} />
        <Tab value="effort" label={t('projects.nav.effort')} />
      </Tabs>
      {view === 'list' && <IssueList slug={workspace.slug} project={project} />}
      {view === 'wbs' && <WbsView slug={workspace.slug} project={project} />}
      {view === 'board' && <BoardView slug={workspace.slug} project={project} />}
      {view === 'office' && <TeamOffice slug={workspace.slug} project={project} />}
      {view === 'effort' && <EffortReport projectKey={project.key} />}
      {editing && <ProjectDialog slug={workspace.slug} project={project} onClose={() => setEditing(false)} />}
      {picking && <OfficeThemeDialog project={project} onClose={() => setPicking(false)} />}
      {removing && (
        <RemoveProjectDialog
          slug={workspace.slug}
          project={project}
          onClose={() => setRemoving(false)}
          onRemoved={() => void navigate(villagePath(workspace.slug, 'archived'), { replace: true })}
        />
      )}
    </>
  );
}
