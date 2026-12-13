import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Skeleton from '@mui/material/Skeleton';
import { keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router';

import { projectPath, projectsPath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import type { VillageTeam } from '@/shared/api/types';
import { HoverTip } from '@/shared/ui/HoverTip';
import { officeScene } from '@/theme/tokens';

import { agentAvatar, assign, buildingArt, CAST_SIZE, moodColor, type OfficeTheme, themeColor, villageGround } from './office-art';
import { FullscreenButton, OfficePopupProvider, openOnly, useOfficePopups, useSceneFullscreen } from './office-popups';
import { useOfficeThemes, useVillageQuery } from './queries';
import { Dot, glass, Ground, Hud, HudChip, paper, World } from './scene';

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
 * 회사 빌리지 (일감 #1058) — 워크스페이스 = 회사, 프로젝트 = 팀 건물(사용자: 「워크 스페이스는 회사인거야」 · 「회사 빌리지를 만들가? 그 빌리지에
 * 팀별로 사무실 건물이 각자 따로 있어」). 건물을 누르면 그 팀 사무실(프로젝트 홈의 「팀 사무실」 탭). 일감이 많은 팀부터 앞자리.
 * 빈 터 「+ 새 팀」은 서버가 프로젝트를 만들 수 있다고 할 때만(표시만 — 판정은 만들기 API).
 */
export function VillagePage() {
  const { workspace } = useWorkspace();
  return (
    <OfficePopupProvider slug={workspace.slug}>
      <Village />
    </OfficePopupProvider>
  );
}

function Village() {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const query = useVillageQuery(workspace.slug);
  const themeFor = useOfficeThemes(workspace.slug);
  const { openList } = useOfficePopups();
  const [full, toggleFull] = useSceneFullscreen();

  if (query.isPending) {
    return <Skeleton variant="rounded" sx={{ width: '100%', aspectRatio: '3 / 2', borderRadius: '22px' }} />;
  }
  if (query.isError) {
    return <Alert severity="error">{t('village.loadFailed')}</Alert>;
  }
  const village = query.data;
  const teams = village.teams ?? [];
  const lots = teams.length + (village.canCreateProject ? 1 : 0);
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
        items.push(<Building key={team.key} team={team} lot={lot} theme={themeFor(team.key)} />);
      } else if (index === teams.length && village.canCreateProject) {
        items.push(<EmptyLot key="new" lot={lot} />);
      }
    });
    blocks.push(
      <>
        <Ground src={villageGround} color={officeScene.grass} />
        {items}
      </>,
    );
  }

  return (
    <World
      fullscreen={full}
      reserve={120}
      blocks={blocks}
      overlay={
        <>
          <Hud
            corner="tl"
            sx={[
              glass,
              {
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 0.25,
                px: { xs: 1.5, sm: 2 },
                py: { xs: 1, sm: 1.5 },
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
          </Hud>
          <Hud corner="tr">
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

function Building({ team, lot, theme }: { team: VillageTeam; lot: [number, number, number]; theme: OfficeTheme }) {
  const { t } = useTranslation('office');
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
    <HoverTip title={tip} placement="top">
      <ButtonBase
        aria-label={tip}
        onClick={() => void navigate(projectPath(workspace.slug, team.key, 'view=office'))}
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
          src={buildingArt(theme)}
          alt=""
          draggable={false}
          sx={{
            width: '100%',
            display: 'block',
            bgcolor: 'transparent',
            filter: working
              ? 'drop-shadow(0 10px 10px rgba(30,40,20,.22))'
              : 'saturate(.55) brightness(.92) drop-shadow(0 10px 10px rgba(30,40,20,.18))',
          }}
          onError={(e) => {
            e.currentTarget.style.background = themeColor[theme];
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
    </HoverTip>
  );
}

function EmptyLot({ lot }: { lot: [number, number, number] }) {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const [left, top, width] = lot;
  return (
    <ButtonBase
      component={RouterLink}
      to={`${projectsPath(workspace.slug)}?new=1`}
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
      <Box component="img" src={buildingArt('empty')} alt="" draggable={false} sx={{ width: '100%', display: 'block' }} />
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
