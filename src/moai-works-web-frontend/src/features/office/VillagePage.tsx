import AddRounded from '@mui/icons-material/AddRounded';
import DomainAddRounded from '@mui/icons-material/DomainAddRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Card from '@mui/material/Card';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { keyframes } from '@mui/material/styles';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router';

import { newIssuePath, projectPath, villagePath, workspacePath, type VillageView } from '@/app/routes';
import { useCan } from '@/features/auth/access';
import { EffortReport } from '@/features/effort/EffortReport';
import { IssueList } from '@/features/issue/IssueList';
import { ArchivedProjects } from '@/features/project/ProjectLists';
import { useProjectsQuery } from '@/features/project/queries';
import { ProjectDialog } from '@/features/project/ProjectDialog';
import { RemoveProjectDialog } from '@/features/project/RemoveProjectDialog';
import { workspaceKeys } from '@/features/workspace/queries';
import { WorkspaceInfoDialog } from '@/features/workspace/WorkspaceInfo';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { workspaceApi } from '@/shared/api/endpoints';
import type { ProjectSummary, VillageTeam } from '@/shared/api/types';
import { date } from '@/shared/lib/format';
import { useLabels } from '@/shared/lib/labels';
import { HoverTip } from '@/shared/ui/HoverTip';
import { officeScene } from '@/theme/tokens';

import { agentAvatar, artFallback, assign, buildingArt, CAST_SIZE, groundArt, isGround, moodColor, type OfficeTheme, themeColor } from './office-art';
import { FullscreenButton, OfficePopupProvider, openOnly, useOfficePopups, useSceneFullscreen } from './office-popups';
import { useOfficeThemes, useVillageQuery } from './queries';
import { Dot, glass, Ground, Hud, HudChip, paper, useNight, World } from './scene';

/** 건물 자리(left % · top % · width %) — 가운데 광장을 둘러싼다(위 둘 · 왼쪽 · 오른쪽 · 아래 둘 · 아래 구석 둘). 블록 하나에 여덟 */
const LOTS: [number, number, number][] = [
  [26, 1, 20],
  [56, 6, 19],
  [2, 31, 20],
  [78, 31, 20],
  [24, 60, 19],
  [57, 61, 18],
  [2, 64, 16],
  [81, 64, 16],
];

const bob = keyframes`0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,-4px)}`;

/**
 * 오피스 빌리지 — 워크스페이스 첫 화면(일감 #1073: 사용자 「프로젝트 메뉴랑 빌리지 메뉴 통합이 필요해 보여」 → 「빌리지쪽으로 통합」 · 「홈도 오피스 빌리지랑
 * 통합 하느건 어때?」 · 「공수 집계 오피스 빌리지 탭으로 넣어」). 보기 넷 — 빌리지 그림(기본) · 일감(워크스페이스 전체, 일감 #1076) · 공수 집계 · 보관함. 고른 보기는 주소(?view=)에 남는다.
 * 예전 홈의 회사 정보 · 내 역할과 할 수 있는 일은 빌리지의 회사 카드를 누르면 창으로 뜬다.
 * 프로젝트 목록 보기는 두지 않는다 — 빌리지 건물이 같은 프로젝트를 모두 보이고, 목록 카드의 내용(주소 이름 · 설명 · 공개 범위 · 수정일)은 건물 카드에 싣는다(사용자 「목록은 빌리지 화면으로 커서 다 되는거 아니야?」).
 * 「새 프로젝트」와 빈 터 「+ 새 팀」은 이 자리에서 만들기 창을 연다(?new=1 로 와도). 보관함 · 만들기는 서버가 준 내 권한으로 가리기만 한다(판정은 api).
 */
export function OfficeVillagePage() {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const can = useCan();
  const navigate = useNavigate();
  const canCreate = can('project.create');
  const canManage = can('project.manage') || can('project.delete');
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const view: VillageView = asked === 'issues' || asked === 'effort' ? asked : asked === 'archived' && canManage ? 'archived' : 'village';
  const [creating, setCreating] = useState(() => canCreate && params.get('new') === '1');
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);
  const create = canCreate && view === 'village' ? () => setCreating(true) : undefined;
  // 새 일감 — 모든 탭에(사용자 「빌리지 페이지에 새일감 등록 버튼이 없다」, 일감 #1083). 일감 탭에서 프로젝트 하나로 걸러 두었으면 그 프로젝트, 아니면 만들 수 있는 첫 프로젝트로 연다
  // (새 일감 화면에서 프로젝트를 바꿀 수 있다). 만들 수 있는 프로젝트가 없으면 단추도 없다 — 판정은 서버가 준 myActions
  const projects = useProjectsQuery(workspace.slug);
  const creatable = (projects.data ?? []).filter((project) => project.myActions.includes('createIssue'));
  const filteredProjects = view === 'issues' ? params.getAll('project') : [];
  const issueTarget = (filteredProjects.length === 1 ? creatable.find((project) => project.key === filteredProjects[0]) : undefined) ?? creatable[0];

  const changeView = (next: VillageView) =>
    setParams(
      (p) => {
        if (next === 'village') {
          p.delete('view');
        } else {
          p.set('view', next);
        }
        return p;
      },
      { replace: true },
    );

  const closeCreate = () => {
    setCreating(false);
    if (params.has('new')) {
      setParams(
        (p) => {
          p.delete('new');
          return p;
        },
        { replace: true },
      );
    }
  };

  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={view}
          onChange={(_, next: VillageView) => changeView(next)}
          variant="scrollable"
          scrollButtons={false}
          aria-label={t('hub.label')}
          sx={{ flex: 1, minWidth: 0 }}
        >
          <Tab value="village" label={t('hub.village')} />
          <Tab value="issues" label={t('hub.issues')} />
          <Tab value="effort" label={t('hub.effort')} />
          {canManage && <Tab value="archived" label={t('hub.archived')} />}
        </Tabs>
        {issueTarget && (
          <>
            <Button
              component={RouterLink}
              to={newIssuePath(workspace.slug, issueTarget.key)}
              variant="contained"
              size="small"
              startIcon={<AddRounded />}
              sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexShrink: 0 }}
            >
              {t('hub.newIssue')}
            </Button>
            <HoverTip title={t('hub.newIssue')}>
              <IconButton
                component={RouterLink}
                to={newIssuePath(workspace.slug, issueTarget.key)}
                color="primary"
                aria-label={t('hub.newIssue')}
                sx={{ display: { xs: 'inline-flex', sm: 'none' }, flexShrink: 0 }}
              >
                <AddRounded />
              </IconButton>
            </HoverTip>
          </>
        )}
        {create && (
          <>
            <Button
              variant="outlined"
              size="small"
              startIcon={<AddRounded />}
              onClick={create}
              sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexShrink: 0 }}
            >
              {t('hub.create')}
            </Button>
            <HoverTip title={t('hub.create')}>
              <IconButton
                color="primary"
                onClick={create}
                aria-label={t('hub.create')}
                sx={{ display: { xs: 'inline-flex', sm: 'none' }, flexShrink: 0 }}
              >
                <DomainAddRounded />
              </IconButton>
            </HoverTip>
          </>
        )}
      </Stack>
      {view === 'village' ? (
        <OfficePopupProvider slug={workspace.slug}>
          <Village onCreate={create} />
        </OfficePopupProvider>
      ) : view === 'issues' ? (
        <IssueList slug={workspace.slug} />
      ) : view === 'effort' ? (
        <EffortReport />
      ) : view === 'archived' ? (
        <Card>
          <ArchivedProjects slug={workspace.slug} onRemove={setRemoving} />
        </Card>
      ) : null}
      {creating && (
        <ProjectDialog slug={workspace.slug} onClose={closeCreate} onSaved={(project) => void navigate(projectPath(workspace.slug, project.key))} />
      )}
      {removing && <RemoveProjectDialog slug={workspace.slug} project={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

/**
 * 예전 주소(/village · /projects · /effort · /issues)를 오피스 빌리지로 돌린다(일감 #1073 · #1076) — projects 는 빌리지(?tab=archived 면 보관함), effort · issues 는 그 탭.
 * ?new=1(새 프로젝트 창)과 그 밖의 값은 그대로 가져간다.
 */
export function LegacyVillageRedirect() {
  const { workspace } = useWorkspace();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  if (pathname.endsWith('/projects')) {
    if (next.get('tab') === 'archived') {
      next.set('view', 'archived');
    }
    next.delete('tab');
  } else if (pathname.endsWith('/effort')) {
    next.set('view', 'effort');
  } else if (pathname.endsWith('/issues')) {
    next.set('view', 'issues');
  }
  const search = next.toString();
  return <Navigate to={`${villagePath(workspace.slug)}${search ? `?${search}` : ''}`} replace />;
}

/** 빌리지 그림 — 일감이 많은 팀부터 앞자리. 빈 터 「+ 새 팀」은 onCreate 가 있을 때만(만들 수 있을 때) */
function Village({ onCreate }: { onCreate?: () => void }) {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const query = useVillageQuery(workspace.slug);
  const themeFor = useOfficeThemes(workspace.slug);
  const dark = useNight();
  const { openList } = useOfficePopups();
  const [full, toggleFull] = useSceneFullscreen();
  const can = useCan();
  const [info, setInfo] = useState(false);
  // 대기 중인 가입 신청 — 신청을 볼 수 있는 사람에게만 묻는다(판정은 api)
  const pending = useQuery({
    queryKey: workspaceKeys.joinRequests(workspace.slug),
    queryFn: () => workspaceApi.pendingRequests(workspace.slug),
    enabled: can('member.request.review'),
  });
  // 건물 카드에 실을 프로젝트 정보(주소 이름 · 설명 · 공개 범위 · 수정일) — 사이드바가 이미 읽은 목록을 같이 쓴다
  const projects = useProjectsQuery(workspace.slug);
  const projectOf = new Map((projects.data ?? []).map((p) => [p.key, p]));

  if (query.isPending) {
    return <Skeleton variant="rounded" sx={{ width: '100%', aspectRatio: '3 / 2', borderRadius: '22px' }} />;
  }
  if (query.isError) {
    return <Alert severity="error">{t('village.loadFailed')}</Alert>;
  }
  const village = query.data;
  const teams = village.teams ?? [];
  const lots = teams.length + (village.canCreateProject && onCreate ? 1 : 0);
  const blockCount = Math.max(1, Math.ceil(lots / LOTS.length));
  const agents = teams.reduce((n, team) => n + team.agentCount, 0);
  const working = teams.reduce((n, team) => n + team.workingAgents, 0);
  const people = new Set(teams.flatMap((team) => (team.humans ?? []).map((h) => h.id))).size;
  const open = teams.reduce((n, team) => n + team.openIssues, 0);
  const overloaded = teams.filter((team) => team.overloaded).length;
  const forMe = teams.reduce((n, team) => n + team.reviewWaitingForMe, 0);

  const blocks: ReactNode[] = [];
  for (let b = 0; b < blockCount; b++) {
    const items: ReactNode[] = [];
    LOTS.forEach((lot, i) => {
      const index = b * LOTS.length + i;
      const team = teams[index];
      if (team) {
        items.push(<Building key={team.key} team={team} project={projectOf.get(team.key)} lot={lot} theme={themeFor(team.key)} />);
      } else if (index === teams.length && village.canCreateProject && onCreate) {
        items.push(<EmptyLot key="new" lot={lot} onClick={onCreate} />);
      }
    });
    blocks.push(
      <>
        <Ground
          src={groundArt(workspace.villageGround, dark)}
          color={dark ? officeScene.groundNight : officeScene.ground[isGround(workspace.villageGround) ? workspace.villageGround : 'meadow']}
        />
        {items}
      </>,
    );
  }

  return (
    <>
      <World
        fullscreen={full}
        blocks={blocks}
        overlay={
          <>
            <Hud corner="tl">
              <ButtonBase
                onClick={() => setInfo(true)}
                aria-label={t('village.infoOpen', { name: village.name })}
                sx={[
                  glass,
                  {
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    gap: 0.25,
                    px: { xs: 1.5, sm: 2 },
                    py: { xs: 1, sm: 1.5 },
                    '&:hover': { transform: 'translateY(-1px)' },
                    transition: 'transform .15s',
                  },
                ]}
              >
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('village.company')}
                </Typography>
                <Typography
                  component="h1"
                  sx={{
                    fontSize: { xs: 16, sm: 20 },
                    fontWeight: 800,
                    lineHeight: 1.25,
                  }}
                >
                  {village.name}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color: 'text.secondary',
                    display: { xs: 'none', sm: 'block' },
                  }}
                >
                  {t('village.summary', {
                    teams: teams.length,
                    agents,
                    working,
                    people,
                  })}
                </Typography>
                <Typography variant="caption" sx={{ color: 'primary.main', fontWeight: 700 }}>
                  {t('village.infoHint')}
                </Typography>
              </ButtonBase>
            </Hud>
            <Hud corner="tr">
              <HudChip
                label={t('village.members')}
                wideOnly
                value={workspace.memberCount}
                to={can('member.read') ? workspacePath(workspace.slug, { path: 'members' }) : undefined}
              />
              {(pending.data?.length ?? 0) > 0 && (
                <HudChip
                  label={t('village.pendingRequests')}
                  value={pending.data?.length}
                  color={officeScene.review}
                  to={workspacePath(workspace.slug, { path: 'requests' })}
                />
              )}
              <HudChip
                label={t('village.openIssues')}
                value={open}
                onClick={() => openList({ title: t('popup.allOpen'), project: null, params: openOnly({ sort: 'priority' }) })}
              />
              {overloaded > 0 && <HudChip label={t('village.overloadedTeams')} value={overloaded} color={officeScene.mood.OVERLOADED} />}
              {forMe > 0 && (
                <HudChip
                  label={t('village.waitingForMe')}
                  value={forMe}
                  color={officeScene.review}
                  onClick={() =>
                    openList({ title: t('popup.forMe'), project: null, params: { manager: 'me', status: ['REQUIREMENT_REVIEW', 'REVIEW'] } })
                  }
                />
              )}
              <FullscreenButton on={full} onToggle={toggleFull} />
            </Hud>
            <Hud
              corner="bl"
              sx={[
                glass,
                {
                  px: 1.5,
                  py: 1,
                  gap: 1.5,
                  fontSize: 12,
                  color: 'text.secondary',
                },
              ]}
            >
              <Legend color={moodColor.WORKING} label={t('village.legendLit')} />
              <Legend color={moodColor.IDLE} label={t('village.legendQuiet')} />
              <Legend color={moodColor.OVERLOADED} label={t('village.legendBubble')} />
            </Hud>
            {teams.length === 0 && (
              <Box
                sx={[
                  glass,
                  {
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%,-50%)',
                    zIndex: 20,
                    p: 2,
                    maxWidth: 360,
                    textAlign: 'center',
                  },
                ]}
              >
                <Typography variant="body2">{t('village.empty')}</Typography>
              </Box>
            )}
          </>
        }
      />
      {info && <WorkspaceInfoDialog onClose={() => setInfo(false)} />}
    </>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
      <Dot color={color} />
      {label}
    </Box>
  );
}

/**
 * 팀 건물 — 누르면 그 팀 사무실. 마우스를 올리면 건물 카드: 예전 프로젝트 목록 카드의 내용(주소 이름 · 설명 · 공개 범위 · 수정일)과
 * 에이전트 · 열린 일감(일감 #1073 — 목록 보기를 빌리지로 합쳤다). 지정 멤버만 읽는 프로젝트는 이름표에 자물쇠.
 */
function Building({ team, project, lot, theme }: { team: VillageTeam; project?: ProjectSummary; lot: [number, number, number]; theme: OfficeTheme }) {
  const dark = useNight();
  const { t } = useTranslation('office');
  const { t: tw } = useTranslation('workspace');
  const labels = useLabels();
  const { workspace } = useWorkspace();
  const navigate = useNavigate();
  const [left, top, width] = lot;

  const working = team.workingAgents > 0;
  const agents = team.agents ?? [];
  const cast = assign(
    agents.map((a) => a.name),
    CAST_SIZE,
  );
  const bubble = team.overloaded
    ? {
        text: t('village.overloadBubble', { share: team.overloadedShare }),
        color: officeScene.mood.OVERLOADED,
      }
    : team.reviewWaitingForMe > 0
      ? {
          text: t('village.reviewBubble', { count: team.reviewWaitingForMe }),
          color: officeScene.manager,
        }
      : null;
  const tip = t('village.enter', {
    name: team.name,
    agents: team.agentCount,
    open: team.openIssues,
  });
  return (
    <Tooltip
      placement="top"
      describeChild
      title={
        <Box sx={{ py: 0.5, maxWidth: 280 }}>
          <Box sx={{ fontWeight: 800, fontSize: 14, overflowWrap: 'anywhere' }}>{team.name}</Box>
          <Box sx={{ fontFamily: 'monospace', fontSize: 11, opacity: 0.8 }}>{team.key}</Box>
          {project?.description && (
            <Box sx={{ mt: 0.75, fontSize: 12, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {project.description}
            </Box>
          )}
          {project && (
            <Box sx={{ mt: 0.75, fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
              {project.visibility === 'RESTRICTED' ? <LockRounded sx={{ fontSize: 14 }} /> : <GroupsRounded sx={{ fontSize: 14 }} />}
              {labels.projectVisibility(project.visibility)} · {tw('projects.updated', { date: date(project.updatedAt) })}
            </Box>
          )}
          <Box sx={{ mt: 0.25, fontSize: 11.5 }}>{t('village.cardStats', { agents: team.agentCount, open: team.openIssues })}</Box>
          <Box sx={{ mt: 0.5, fontSize: 11, opacity: 0.8 }}>{t('village.cardEnter')}</Box>
        </Box>
      }
    >
      <ButtonBase
        aria-label={tip}
        onClick={() => void navigate(projectPath(workspace.slug, team.key))}
        sx={{
          position: 'absolute',
          left: `${left}%`,
          top: `${top}%`,
          width: `${width}%`,
          display: 'block',
          zIndex: 2,
          transformOrigin: '50% 80%',
          transition: 'transform .2s',
          borderRadius: 4,
          '&:hover, &.Mui-focusVisible': {
            transform: 'translateY(-4px) scale(1.03)',
            zIndex: 6,
          },
        }}
      >
        {bubble && (
          <Box
            component="span"
            sx={{
              position: 'absolute',
              left: '50%',
              top: '2%',
              transform: 'translateX(-50%)',
              zIndex: 3,
              bgcolor: bubble.color,
              color: officeScene.onColor,
              fontSize: { xs: 10, sm: 12.5 },
              fontWeight: 800,
              borderRadius: '12px',
              px: { xs: 0.9, sm: 1.4 },
              py: { xs: 0.4, sm: 0.6 },
              whiteSpace: 'nowrap',
              boxShadow: '0 6px 14px rgba(0,0,0,.2)',
              animation: `${bob} 2.4s ease-in-out infinite`,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: '50%',
                bottom: -6,
                ml: '-6px',
                border: '6px solid transparent',
                borderBottom: 0,
                borderTopColor: bubble.color,
              },
            }}
          >
            {bubble.text}
          </Box>
        )}
        {!working && (
          <Box
            component="span"
            aria-hidden
            sx={{
              position: 'absolute',
              right: '22%',
              top: '14%',
              zIndex: 3,
              fontWeight: 800,
              color: officeScene.onColor,
              fontSize: { xs: 11, sm: 16 },
              letterSpacing: 2,
              textShadow: '0 2px 6px rgba(0,0,0,.35)',
            }}
          >
            z z
          </Box>
        )}
        <Box
          component="img"
          src={buildingArt(theme, dark)}
          alt=""
          draggable={false}
          sx={(th) => ({
            width: '100%',
            display: 'block',
            bgcolor: 'transparent',
            filter: working
              ? 'drop-shadow(0 10px 10px rgba(30,40,20,.22))'
              : 'saturate(.55) brightness(.92) drop-shadow(0 10px 10px rgba(30,40,20,.18))',
            // 밤 그림 — 일하는 팀은 불 켜진 그림 그대로, 조용한 팀은 불을 끈 듯 어둡게
            ...th.applyStyles('dark', {
              filter: working ? 'drop-shadow(0 10px 10px rgba(0,0,0,.35))' : `${officeScene.night.dim} drop-shadow(0 10px 10px rgba(0,0,0,.3))`,
            }),
          })}
          onError={(e) => {
            if (dark) {
              artFallback(e.currentTarget);
            } else {
              e.currentTarget.style.background = themeColor[theme];
            }
          }}
        />
        <Box
          component="span"
          sx={(th) => ({
            position: 'absolute',
            left: '50%',
            bottom: '-4%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 0.5, sm: 1 },
            whiteSpace: 'nowrap',
            px: { xs: 0.9, sm: 1.25 },
            py: { xs: 0.4, sm: 0.75 },
            borderRadius: 999,
            bgcolor: paper(th, 0.92),
            color: 'text.primary',
            boxShadow: '0 6px 16px rgba(18,23,34,.18)',
            fontSize: { xs: 10, sm: 13 },
          })}
        >
          {project?.visibility === 'RESTRICTED' && <LockRounded aria-hidden sx={{ fontSize: { xs: 12, sm: 15 }, color: 'text.secondary' }} />}
          <b>{team.name}</b>
          <Box component="span" sx={{ display: { xs: 'none', sm: 'flex' } }}>
            {agents.slice(0, 4).map((a, i) => (
              <Box
                key={a.name}
                component="img"
                src={agentAvatar(cast.get(a.name.toLowerCase()) ?? 0)}
                alt=""
                sx={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  ml: i ? '-6px' : 0,
                  boxShadow: (th) => `0 0 0 2px ${th.palette.background.paper}`,
                  objectFit: 'cover',
                }}
              />
            ))}
            {agents.length > 4 && (
              <Box
                component="span"
                sx={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: 'text.secondary',
                  ml: 0.5,
                  alignSelf: 'center',
                }}
              >
                +{agents.length - 4}
              </Box>
            )}
          </Box>
          <Dot color={working ? moodColor.WORKING : moodColor.IDLE} size={9} />
        </Box>
      </ButtonBase>
    </Tooltip>
  );
}

function EmptyLot({ lot, onClick }: { lot: [number, number, number]; onClick: () => void }) {
  const dark = useNight();
  const { t } = useTranslation('office');
  const [left, top, width] = lot;
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        position: 'absolute',
        left: `${left}%`,
        top: `${top}%`,
        width: `${width}%`,
        display: 'block',
        zIndex: 2,
        borderRadius: 4,
        '&:hover': { transform: 'translateY(-3px)' },
        transition: 'transform .2s',
      }}
    >
      <Box
        component="img"
        src={buildingArt('empty', dark)}
        alt=""
        draggable={false}
        onError={(e) => artFallback(e.currentTarget)}
        sx={{ width: '100%', display: 'block' }}
      />
      <Box
        component="span"
        sx={(th) => ({
          position: 'absolute',
          left: '50%',
          bottom: '-4%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          whiteSpace: 'nowrap',
          px: 1.75,
          py: 0.75,
          borderRadius: '14px',
          bgcolor: paper(th, 0.84),
          color: 'text.primary',
          fontSize: { xs: 10, sm: 13 },
        })}
      >
        <b>{t('village.newTeam')}</b>
        <Box
          component="span"
          sx={{
            fontSize: 11,
            color: 'text.secondary',
            display: { xs: 'none', sm: 'block' },
          }}
        >
          {t('village.newTeamHint')}
        </Box>
      </Box>
    </ButtonBase>
  );
}
