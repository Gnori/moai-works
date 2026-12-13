import AssessmentRounded from '@mui/icons-material/AssessmentRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { villagePath } from '@/app/routes';
import type { OfficeAgent, OfficeHuman, ProjectDetail, ProjectOffice } from '@/shared/api/types';
import { officeScene } from '@/theme/tokens';

import { agentArt, assign, CAST_SIZE, managerArt, managerColor, moodColor, roomArt, shortNames, themeColor } from './office-art';
import { FullscreenButton, OfficePopupProvider, openOnly, useOfficePopups, useSceneFullscreen } from './office-popups';
import { AgentSheet, HumanSheet, ReportSheet, useWaitSummary } from './OfficeSheets';
import { useOfficeQuery, useOfficeThemes } from './queries';
import { Dot, glass, Ground, Hud, HudChip, Sprite, useNight, World } from './scene';

/** 왼쪽 열린 바닥의 책상 자리(left % · bottom % · width %) — 뒷줄 넷 · 앞줄 넷. 오른쪽 유리방은 관리자 둘 */
const BACK: [number, number, number][] = [
  [3, 40, 15],
  [18, 40, 15],
  [33, 40, 15],
  [48, 40, 15],
];
const FRONT: [number, number, number][] = [
  [1, 11, 17.5],
  [17.5, 11, 17.5],
  [34, 11, 17.5],
  [50.5, 11, 17.5],
];
const BOOTH: [number, number, number][] = [
  [70.5, 16, 14],
  [84, 16, 14],
];
/** 한 방에 앉는 에이전트 — 더 많으면 방을 하나 더(아래 · 좁은 화면에서는 옆) */
const SEATS = BACK.length + FRONT.length;

type Panel = { kind: 'agent'; name: string } | { kind: 'human'; id: string } | { kind: 'report' } | null;

/**
 * 팀 사무실 (일감 #1058) — 프로젝트 홈의 「팀 사무실」 탭. 사무실 그림 위에 에이전트(바닥 · 헤드셋)와 관리자(유리방 · 사람)를 앉힌다.
 * 그림이 상태를 보인다: 일하는 중(모니터) · 쏠림(높이 쌓인 서류 · 땀) · 막힘(모래시계) · 대기(…) · 쉬는 중(커피). 일이 많은 에이전트가 앞줄 가운데.
 * 누르면 그 자리(옆 패널), 「팀 리포트」는 쏠림 · 모듈 × 에이전트 · 목록. 숫자는 api 한 곳(GET …/office)이 모은다.
 */
export function TeamOffice({ slug, project }: { slug: string; project: ProjectDetail }) {
  const { t } = useTranslation('office');
  const query = useOfficeQuery(slug, project.key);
  const [panel, setPanel] = useState<Panel>(null);

  if (query.isPending) {
    return <Skeleton variant="rounded" sx={{ width: '100%', aspectRatio: '3 / 2', borderRadius: '22px' }} />;
  }
  if (query.isError) {
    return <Alert severity="error">{t('office.loadFailed')}</Alert>;
  }
  return (
    <OfficePopupProvider slug={slug}>
      <Scene slug={slug} office={query.data} panel={panel} setPanel={setPanel} />
    </OfficePopupProvider>
  );
}

function Scene({ slug, office, panel, setPanel }: { slug: string; office: ProjectOffice; panel: Panel; setPanel: (p: Panel) => void }) {
  const { t } = useTranslation('office');
  const agents = useMemo(() => office.agents ?? [], [office.agents]);
  const humans = office.humans ?? [];
  const cast = useMemo(
    () =>
      assign(
        agents.map((a) => a.name),
        CAST_SIZE,
      ),
    [agents],
  );
  const managerCast = assign(
    humans.map((h) => h.person.id),
    2,
  );
  const labels = useMemo(() => shortNames(agents.map((a) => a.name)), [agents]);
  const theme = useOfficeThemes(slug)(office.project);
  const dark = useNight();
  const working = agents.filter((a) => a.mood === 'WORKING' || a.mood === 'OVERLOADED').length;
  const overloaded = agents.find((a) => a.name === office.overloaded);
  const castOf = (name: string) => cast.get(name.toLowerCase()) ?? 0;
  const { openList } = useOfficePopups();
  const [full, toggleFull] = useSceneFullscreen();
  const waitSummary = useWaitSummary();

  const agentSprite = (a: OfficeAgent, [left, bottom, width]: [number, number, number]) => (
    <Sprite
      key={a.name}
      src={agentArt(castOf(a.name), a.mood)}
      left={left}
      bottom={bottom}
      width={width}
      label={labels.get(a.name) ?? a.name}
      dot={moodColor[a.mood]}
      count={a.open}
      hot={a.mood === 'OVERLOADED'}
      tip={[
        t('office.openAgent', { name: a.name, mood: t(`mood.${a.mood}`), open: a.open }),
        a.mood === 'BLOCKED' || a.mood === 'WAITING' ? waitSummary(a) : '',
      ]
        .filter(Boolean)
        .join(' — ')}
      onClick={() => setPanel({ kind: 'agent', name: a.name })}
    />
  );
  const humanSprite = (h: OfficeHuman, [left, bottom, width]: [number, number, number]) => {
    const waiting = h.requirementReview + h.resultReview;
    const name = h.person.displayName ?? h.person.username ?? '';
    return (
      <Sprite
        key={h.person.id}
        src={managerArt(managerCast.get(h.person.id.toLowerCase()) ?? 0, waiting > 0)}
        left={left}
        bottom={bottom}
        width={width}
        label={name}
        dot={managerColor}
        count={waiting}
        tip={t('office.openHuman', { name, managing: h.managing, waiting })}
        onClick={() => setPanel({ kind: 'human', id: h.person.id })}
      />
    );
  };

  // 방마다 여덟 — 일이 많은 넷이 앞줄(가장 바쁜 에이전트가 가운데), 다음 넷이 뒷줄
  const rooms: ReactNode[] = [];
  const roomCount = Math.max(1, Math.ceil(agents.length / SEATS));
  for (let r = 0; r < roomCount; r++) {
    const group = agents.slice(r * SEATS, (r + 1) * SEATS);
    const front = [2, 0, 1, 3].map((i) => group[i]).filter((a): a is OfficeAgent => !!a);
    const back = group.slice(4);
    rooms.push(
      <>
        <Ground src={roomArt(theme, dark)} color={dark ? officeScene.groundNight : themeColor[theme]} />
        {back.map((a, i) => agentSprite(a, BACK[i] ?? BACK[0]!))}
        {front.map((a, i) => agentSprite(a, FRONT[i] ?? FRONT[0]!))}
        {r === 0 && (
          <>
            <Box
              component="span"
              sx={{
                position: 'absolute',
                right: '2.5%',
                top: '44%',
                display: { xs: 'none', sm: 'block' },
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '.06em',
                color: officeScene.onColor,
                bgcolor: officeScene.boothLabel,
                borderRadius: 1.5,
                px: 1,
                py: 0.25,
              }}
            >
              {t('office.booth')}
              {humans.length > BOOTH.length ? ` ${t('office.more', { count: humans.length - BOOTH.length })}` : ''}
            </Box>
            {humans.slice(0, BOOTH.length).map((h, i) => humanSprite(h, BOOTH[i] ?? BOOTH[0]!))}
          </>
        )}
      </>,
    );
  }

  const selectedAgent = panel?.kind === 'agent' ? agents.find((a) => a.name === panel.name) : undefined;
  const selectedHuman = panel?.kind === 'human' ? humans.find((h) => h.person.id === panel.id) : undefined;

  return (
    <>
      <World
        fullscreen={full}
        blocks={rooms}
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
              <Typography
                component={RouterLink}
                to={villagePath(slug)}
                variant="caption"
                sx={{
                  color: 'text.secondary',
                  fontWeight: 700,
                  textDecoration: 'none',
                  '&:hover': { textDecoration: 'underline' },
                }}
              >
                ← {t('office.backToVillage')}
              </Typography>
              <Typography
                component="h2"
                sx={{
                  fontSize: { xs: 15, sm: 19 },
                  fontWeight: 800,
                  lineHeight: 1.25,
                }}
              >
                {t('office.headline', {
                  agents: agents.length,
                  humans: humans.length,
                })}
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  color: 'text.secondary',
                  display: { xs: 'none', sm: 'block' },
                }}
              >
                {t('office.sub', { working, open: office.openIssues })}
              </Typography>
            </Hud>
            <Hud corner="tr">
              {overloaded && (
                <HudChip
                  label={t('office.overload')}
                  value={`${office.overloadedShare}%`}
                  color={officeScene.mood.OVERLOADED}
                  onClick={() => setPanel({ kind: 'agent', name: overloaded.name })}
                />
              )}
              <HudChip
                label={t('office.reviewWaiting')}
                value={office.reviewWaiting}
                color={officeScene.review}
                onClick={() =>
                  openList({ title: t('popup.reviewWaiting'), project: office.project, params: { status: ['REQUIREMENT_REVIEW', 'REVIEW'] } })
                }
              />
              <HudChip
                label={t('office.overdue')}
                value={office.overdueIssues}
                color={officeScene.overdue}
                onClick={() => openList({ title: t('popup.overdue'), project: office.project, params: openOnly({ sort: 'due' }) })}
              />
              <Box sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
                <HudChip label={t('office.report')} value="▸" onClick={() => setPanel({ kind: 'report' })} />
              </Box>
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
              {(['OVERLOADED', 'WORKING', 'BLOCKED', 'WAITING', 'IDLE'] as const).map((m) => (
                <Box
                  key={m}
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.75,
                  }}
                >
                  <Dot color={moodColor[m]} />
                  {t(`mood.${m}`)}
                </Box>
              ))}
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                <Dot color={managerColor} />
                {t('office.manager')}
              </Box>
            </Hud>
            <Hud corner="br">
              <ButtonBase
                onClick={() => setPanel({ kind: 'report' })}
                sx={[
                  glass,
                  {
                    gap: 1,
                    px: 2,
                    py: 1.25,
                    fontWeight: 800,
                    fontSize: 13.5,
                    '&:hover': { transform: 'translateY(-1px)' },
                    transition: 'transform .15s',
                  },
                ]}
              >
                <AssessmentRounded fontSize="small" />
                {t('office.report')}
              </ButtonBase>
            </Hud>
            {agents.length === 0 && (
              <Box
                sx={[
                  glass,
                  {
                    position: 'absolute',
                    left: { xs: '50%', sm: '32%' },
                    top: '50%',
                    transform: 'translate(-50%,-50%)',
                    zIndex: 20,
                    p: 2,
                    maxWidth: 340,
                    textAlign: 'center',
                  },
                ]}
              >
                <Typography variant="body2">{t('office.empty')}</Typography>
              </Box>
            )}
          </>
        }
      />
      <AgentSheet
        slug={slug}
        office={office}
        agent={selectedAgent}
        castOf={castOf}
        onPick={(name) => setPanel({ kind: 'agent', name })}
        onClose={() => setPanel(null)}
      />
      <HumanSheet
        slug={slug}
        office={office}
        human={selectedHuman}
        index={selectedHuman ? (managerCast.get(selectedHuman.person.id.toLowerCase()) ?? 0) : 0}
        onClose={() => setPanel(null)}
      />
      <ReportSheet
        open={panel?.kind === 'report'}
        office={office}
        castOf={castOf}
        managerIndex={(id) => managerCast.get(id.toLowerCase()) ?? 0}
        labels={labels}
        onPickAgent={(name) => setPanel({ kind: 'agent', name })}
        onPickHuman={(id) => setPanel({ kind: 'human', id })}
        onClose={() => setPanel(null)}
      />
    </>
  );
}
