import CloseRounded from '@mui/icons-material/CloseRounded';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import { alpha, useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useIssueTypesQuery } from '@/features/issue/queries';
import { IssueStatusChip } from '@/features/issue/IssueStatusChip';
import { useWorkspace } from '@/features/workspace/workspace-context';
import {
  issueStatuses,
  type IssueStatus,
  type OfficeAgent,
  type OfficeHuman,
  type OfficeWait,
  type OfficeWaitKind,
  type ProjectOffice,
} from '@/shared/api/types';
import { fromNow } from '@/shared/lib/format';
import { useLabels } from '@/shared/lib/labels';
import { HoverTip } from '@/shared/ui/HoverTip';
import { officeScene } from '@/theme/tokens';

import { agentArt, agentAvatar, managerArt, managerAvatar, managerColor, moodColor } from './office-art';
import { Dot, Face, paper } from './scene';
import { openOnly, useOfficePopups } from './office-popups';

/**
 * 팀 사무실의 옆 패널 (일감 #1058) — 에이전트 자리 · 관리자 자리 · 팀 리포트. 넓은 화면은 오른쪽, 좁은 화면은 아래에서 올라온다.
 * 숫자는 받은 그대로 보인다(다시 셈하지 않는다). 「나눌 만한 동료」는 보여 주기만 한다 — 일감을 옮기는 것은 사람 · Agent 의 몫.
 */

/** 상태 막대의 색 — 등록 회색 · 진행 파랑 · 테스트 하늘 · 확인 보라 · 확인완료 초록 · 보류 주황 */
const statusFill: Partial<Record<IssueStatus, string>> = officeScene.status;

function Sheet({
  open,
  onClose,
  label,
  width = 440,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** 패널 이름(읽기 도구) */
  label: string;
  width?: number;
  children: ReactNode;
}) {
  const { t } = useTranslation('office');
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <Drawer
      anchor={narrow ? 'bottom' : 'right'}
      open={open}
      onClose={onClose}
      slotProps={{
        backdrop: { sx: { bgcolor: officeScene.backdrop } },
        paper: {
          role: 'dialog',
          'aria-label': label,
          sx: {
            width: narrow ? 'auto' : width,
            maxWidth: '100%',
            maxHeight: narrow ? '82vh' : undefined,
            m: narrow ? 0 : 1.75,
            height: narrow ? 'auto' : 'calc(100% - 28px)',
            borderRadius: narrow ? '20px 20px 0 0' : '20px',
            bgcolor: paper(theme, 0.94),
            backdropFilter: 'blur(14px) saturate(1.3)',
            p: { xs: 2, sm: 2.5 },
            pt: { xs: 2, sm: 2.25 },
          },
        },
      }}
    >
      <IconButton aria-label={t('close')} onClick={onClose} size="small" sx={{ position: 'absolute', right: 12, top: 12 }}>
        <CloseRounded fontSize="small" />
      </IconButton>
      {children}
    </Drawer>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Box sx={{ mt: 2.25 }}>
      <Typography
        variant="caption"
        component="h3"
        sx={{
          display: 'block',
          fontWeight: 800,
          color: 'text.secondary',
          mb: 1,
        }}
      >
        {title}
        {hint && (
          <Box component="span" sx={{ fontWeight: 500 }}>
            {' '}
            {hint}
          </Box>
        )}
      </Typography>
      {children}
    </Box>
  );
}

function Stats({ items }: { items: { label: string; value: ReactNode; color?: string }[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(${items.length}, 1fr)`,
        mt: 2,
        border: 1,
        borderColor: 'divider',
        borderRadius: 3,
        bgcolor: 'background.paper',
      }}
    >
      {items.map((it, i) => (
        <Box
          key={it.label}
          sx={{
            px: 1.25,
            py: 1,
            borderLeft: i ? 1 : 0,
            borderColor: 'divider',
            minWidth: 0,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              color: 'text.secondary',
              whiteSpace: 'nowrap',
            }}
          >
            {it.label}
          </Typography>
          <Typography sx={{ fontSize: 17, fontWeight: 800, color: it.color }}>{it.value}</Typography>
        </Box>
      ))}
    </Box>
  );
}

/**
 * 모듈 × 에이전트 칸의 툴팁 — 「모듈 · 에이전트」 아래 상태별 · 유형별 수(수는 오른쪽 맞춤), 끝에 합계(일감 #1132 — 사용자:
 * 「숫자들에 마우스오버하면 … 가독성 좋게 상태별로 몇개인지」 · 「일감 유형까지 보여야 겠다. 새기능, 버그, 기술조사 등등」)
 */
function CellTip({
  module,
  agent,
  total,
  statuses,
  types,
  typeName,
}: {
  module: string;
  agent: string;
  total: number;
  statuses?: Partial<Record<IssueStatus, number>>;
  types?: Record<string, number>;
  typeName: (key: string) => string;
}) {
  const { t } = useTranslation('office');
  const labels = useLabels();
  const rows = (items: { key: string; label: string; n: number; color?: string }[]) =>
    items.map((it) => (
      <Box key={it.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, py: 0.125 }}>
        {it.color && <Dot color={it.color} />}
        <Box component="span" sx={{ flex: 1, whiteSpace: 'nowrap' }}>
          {it.label}
        </Box>
        <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', pl: 2 }}>
          {it.n}
        </Box>
      </Box>
    ));
  const statusRows = issueStatuses
    .filter((s) => (statuses?.[s] ?? 0) > 0)
    .map((s) => ({ key: s, label: labels.issueStatus(s), n: statuses?.[s] ?? 0, color: statusFill[s] ?? officeScene.status.NEW }));
  const typeRows = Object.entries(types ?? {}).map(([key, n]) => ({ key, label: typeName(key), n }));
  const head = { fontSize: 11, color: 'text.secondary', fontWeight: 600, mt: 0.75, mb: 0.25 } as const;
  return (
    <Box sx={{ minWidth: 180, fontSize: 12.5, py: 0.25 }}>
      <Box sx={{ fontWeight: 700 }}>{agent}</Box>
      <Box sx={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11.5, color: 'text.secondary' }}>{module}</Box>
      {statusRows.length > 0 && (
        <>
          <Box sx={head}>{t('report.cellStatus')}</Box>
          {rows(statusRows)}
        </>
      )}
      {typeRows.length > 0 && (
        <>
          <Box sx={head}>{t('report.cellType')}</Box>
          {rows(typeRows)}
        </>
      )}
      <Box sx={{ display: 'flex', borderTop: 1, borderColor: 'divider', mt: 0.75, pt: 0.5, fontWeight: 700 }}>
        <Box component="span" sx={{ flex: 1 }}>
          {t('report.cellTotal')}
        </Box>
        <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {total}
        </Box>
      </Box>
    </Box>
  );
}

/** 열린 일감의 상태별 막대 */
export function StatusBar({ counts }: { counts?: Partial<Record<IssueStatus, number>> }) {
  const parts = issueStatuses.filter((s) => (counts?.[s] ?? 0) > 0);
  return (
    <Box
      sx={{
        display: 'flex',
        height: 8,
        borderRadius: 999,
        overflow: 'hidden',
        bgcolor: 'action.hover',
        mt: 1,
      }}
    >
      {parts.map((s) => (
        <Box key={s} sx={{ flex: counts?.[s] ?? 0, bgcolor: statusFill[s] ?? officeScene.status.NEW }} />
      ))}
    </Box>
  );
}

function MoodLine({ agent, average }: { agent: OfficeAgent; average: number }) {
  const { t } = useTranslation('office');
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      <Dot color={moodColor[agent.mood]} />
      {t(`mood.${agent.mood}`)}
      {agent.mood === 'OVERLOADED' && average > 0 ? t('agent.loadRatio', { ratio: agent.loadRatio }) : ''}
    </Box>
  );
}

/** 지금 하는 일감 한 줄 — 없으면 상태의 까닭 */
export function NowLine({ agent }: { agent: OfficeAgent }) {
  const { t } = useTranslation('office');
  const waitSummary = useWaitSummary();
  if (agent.now) {
    return (
      <>
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {t('agent.now')}
        </Box>{' '}
        #{agent.now.number} {agent.now.title}
      </>
    );
  }
  const summary = waitSummary(agent);
  const line =
    agent.mood === 'BLOCKED' || agent.mood === 'WAITING' || agent.mood === 'IDLE'
      ? `${t(`moodLine.${agent.mood}`, { count: agent.open })}${summary ? ` — ${summary}` : ''}`
      : '';
  return (
    <Box component="span" sx={{ color: 'text.secondary' }}>
      {line}
    </Box>
  );
}

const waitKinds: readonly OfficeWaitKind[] = ['HOLD', 'REVIEW', 'PREDECESSOR', 'NOT_STARTED'];

function personName(p: { displayName?: string | null; username?: string | null } | null | undefined): string {
  return p ? (p.displayName ?? p.username ?? '') : '';
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * 막힘 · 대기의 까닭 한 줄 — 「보류 1 · 확인 대기 2 — 까닭: … — moaiworks01 의 확인을 기다림」 (2026-12-13 사용자: 「막림, 대기 등은 어떤 이유로 막히고 대기중인지」).
 * 서버가 준 까닭(waitCounts · waits)을 그대로 잇는다. 까닭이 없으면 빈 글.
 */
export function useWaitSummary(): (agent: OfficeAgent) => string {
  const { t } = useTranslation('office');
  return (agent) => {
    const counts = agent.waitCounts ?? {};
    const parts = waitKinds.filter((k) => (counts[k] ?? 0) > 0).map((k) => `${t(`wait.${k}`)} ${counts[k]}`);
    if (parts.length === 0) {
      return '';
    }
    const waits = agent.waits ?? [];
    const hold = waits.find((w) => w.kind === 'HOLD' && w.note);
    const review = waits.find((w) => w.kind === 'REVIEW' && w.waitingOn);
    const before = waits.find((w) => w.kind === 'PREDECESSOR' && (w.blockedBy ?? []).length > 0);
    const extra: string[] = [];
    if (hold?.note) {
      extra.push(t('wait.holdNote', { note: clip(hold.note, 48) }));
    }
    if (review?.waitingOn) {
      extra.push(t('wait.reviewOn', { name: personName(review.waitingOn) }));
    }
    if (before) {
      extra.push(`${t('wait.predecessor')} ${(before.blockedBy ?? []).map((n) => `#${n}`).join(' ')}`);
    }
    return [parts.join(' · '), ...extra].join(' — ');
  };
}

/** 막힘 · 대기 일감 한 줄 — 까닭 종류 · 일감 · 그 까닭(보류 까닭 · 기다리는 관리자 · 앞 일감 · 등록만) · 언제부터 */
function WaitRow({ wait }: { wait: OfficeWait }) {
  const { t } = useTranslation('office');
  const { openIssue } = useOfficePopups();
  const color: Record<OfficeWaitKind, string> = {
    HOLD: officeScene.status.ON_HOLD ?? officeScene.overdue,
    REVIEW: officeScene.review,
    PREDECESSOR: officeScene.mood.BLOCKED,
    NOT_STARTED: officeScene.mood.WAITING,
  };
  let detail: ReactNode;
  if (wait.kind === 'HOLD') {
    detail = wait.note ? t('wait.holdNote', { note: wait.note }) : t('wait.noNote');
  } else if (wait.kind === 'REVIEW') {
    detail = (
      <>
        {wait.waitingOn ? t('wait.reviewOn', { name: personName(wait.waitingOn) }) : t(`wait.REVIEW`)}
        {wait.note && (
          <Box component="span" sx={{ display: 'block' }}>
            {t('wait.reviewNote', { note: wait.note })}
          </Box>
        )}
      </>
    );
  } else if (wait.kind === 'PREDECESSOR') {
    detail = (
      <>
        {t('wait.predecessor')}{' '}
        {(wait.blockedBy ?? []).map((n) => (
          <Link key={n} component="button" type="button" onClick={() => openIssue(n)} sx={{ fontWeight: 700, mr: 0.75, verticalAlign: 'baseline' }}>
            #{n}
          </Link>
        ))}
      </>
    );
  } else {
    detail = t('wait.notStarted');
  }
  return (
    <Box sx={{ py: 0.85, borderBottom: 1, borderColor: 'divider', fontSize: 13 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box
          component="span"
          sx={{
            flex: 'none',
            px: 0.75,
            borderRadius: 1,
            fontSize: 11.5,
            fontWeight: 800,
            color: officeScene.onColor,
            bgcolor: color[wait.kind],
          }}
        >
          {t(`wait.${wait.kind}`)}
        </Box>
        <Link
          component="button"
          type="button"
          onClick={() => openIssue(wait.number)}
          underline="hover"
          sx={{ flex: 1, minWidth: 0, textAlign: 'left', color: 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          <Box component="span" sx={{ color: 'text.secondary' }}>
            #{wait.number}
          </Box>{' '}
          {wait.title}
        </Link>
        {wait.since && (
          <Box component="span" sx={{ flex: 'none', fontSize: 11.5, color: 'text.secondary' }}>
            {t('wait.since', { time: fromNow(wait.since) })}
          </Box>
        )}
      </Box>
      <Box sx={{ mt: 0.4, pl: 0.25, fontSize: 12.5, color: 'text.secondary', wordBreak: 'break-word' }}>{detail}</Box>
    </Box>
  );
}

/** 같은 모듈을 맡고 일이 적은 동료 — 열린 일감이 적고, 7일에 많이 끝낸 순으로 둘 */
function matesOf(agent: OfficeAgent, all: OfficeAgent[]): OfficeAgent[] {
  const mine = new Set((agent.modules ?? []).map((m) => m.key));
  return all
    .filter((a) => a.name !== agent.name && a.active && a.open < agent.open && (a.modules ?? []).some((m) => mine.has(m.key)))
    .sort((a, b) => a.open - b.open || b.done7d - a.done7d)
    .slice(0, 2);
}

export function AgentSheet({
  office,
  agent,
  castOf,
  onPick,
  onClose,
}: {
  slug: string;
  office: ProjectOffice;
  agent: OfficeAgent | undefined;
  castOf: (name: string) => number;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('office');
  const { openIssue, openList } = useOfficePopups();
  const agents = office.agents ?? [];
  const waits = agent?.waits ?? [];
  const waitTotal = Object.values(agent?.waitCounts ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);
  const mates = agent && agent.open > office.averageOpen ? matesOf(agent, agents) : [];
  const days = agent?.doneByDay ?? [];
  const max = Math.max(1, ...days);
  return (
    <Sheet open={!!agent} onClose={onClose} label={agent?.name ?? ''}>
      {agent && (
        <>
          <Box sx={{ display: 'flex', gap: 1.75, alignItems: 'center', pr: 4 }}>
            <Box component="img" src={agentArt(castOf(agent.name), agent.mood)} alt="" sx={{ width: 112, flex: 'none' }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800, wordBreak: 'break-all' }}>
                {agent.name}
              </Typography>
              <MoodLine agent={agent} average={office.averageOpen} />
              <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.5 }}>
                {agent.owner
                  ? t('agent.owner', {
                      name: agent.owner.displayName ?? agent.owner.username,
                    })
                  : t('agent.noOwner')}
                {!agent.active && ` · ${t('agent.inactive')}`}
                {agent.lastActivityAt && ` · ${t('agent.lastActivity', { time: fromNow(agent.lastActivityAt) })}`}
              </Typography>
            </Box>
          </Box>
          <Stats
            items={[
              { label: t('agent.open'), value: agent.open },
              {
                label: t('agent.overdue'),
                value: agent.overdue,
                color: agent.overdue ? 'error.main' : undefined,
              },
              { label: t('agent.done7d'), value: agent.done7d },
              {
                label: t('agent.hours7d'),
                value: t('agent.hours', { hours: Number(agent.hours7d) }),
              },
            ]}
          />
          <StatusBar counts={agent.openByStatus} />
          <Section title={t('agent.nowNext')}>
            {(agent.next ?? []).length === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                <NowLine agent={agent} />
              </Typography>
            ) : (
              (agent.next ?? []).map((i) => (
                <Box
                  key={i.number}
                  component="button"
                  type="button"
                  onClick={() => openIssue(i.number)}
                  sx={{
                    display: 'flex',
                    width: '100%',
                    textAlign: 'left',
                    border: 0,
                    bgcolor: 'transparent',
                    font: 'inherit',
                    cursor: 'pointer',
                    alignItems: 'center',
                    gap: 1,
                    py: 0.85,
                    borderBottom: 1,
                    borderColor: 'divider',
                    fontSize: 13,
                    color: 'text.primary',
                    textDecoration: 'none',
                    '&:hover': { bgcolor: 'action.hover' },
                  }}
                >
                  <IssueStatusChip status={i.status} />
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    #{i.number}
                  </Box>
                  <Box
                    component="span"
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {i.title}
                  </Box>
                  {i.overdue && (
                    <Box
                      component="span"
                      sx={{
                        color: 'error.main',
                        fontSize: 12,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t('agent.overdue')}
                    </Box>
                  )}
                </Box>
              ))
            )}
            {agent.open > 0 && (
              <Link
                component="button"
                type="button"
                onClick={() =>
                  openList({
                    title: t('popup.agentOpen', { name: agent.name }),
                    project: office.project,
                    params: openOnly({ agentSession: agent.name, sort: 'priority' }),
                  })
                }
                sx={{
                  display: 'inline-block',
                  mt: 1,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {t('agent.allIssues', { count: agent.open })}
              </Link>
            )}
          </Section>
          {waits.length > 0 && (
            <Section title={agent.mood === 'BLOCKED' || agent.mood === 'WAITING' ? t(`wait.title${agent.mood}`) : t('wait.title')}>
              {waits.map((w) => (
                <WaitRow key={w.number} wait={w} />
              ))}
              {waitTotal > waits.length && (
                <Link
                  component="button"
                  type="button"
                  onClick={() =>
                    openList({
                      title: t('popup.agentOpen', { name: agent.name }),
                      project: office.project,
                      params: { agentSession: agent.name, status: ['ON_HOLD', 'REQUIREMENT_REVIEW', 'REVIEW', 'NEW'], sort: 'priority' },
                    })
                  }
                  sx={{ display: 'inline-block', mt: 1, fontSize: 13, fontWeight: 700 }}
                >
                  {t('wait.more', { count: waitTotal - waits.length })}
                </Link>
              )}
            </Section>
          )}
          <Section title={t('agent.modules')}>
            {(agent.modules ?? []).length === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {t('agent.noModules')}
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {(agent.modules ?? []).map((m) => (
                  <HoverTip key={m.key} title={m.name}>
                    <Box
                      component="button"
                      type="button"
                      onClick={() =>
                        openList({
                          title: t('popup.agentModule', { name: agent.name, module: m.key }),
                          project: office.project,
                          params: openOnly({ agentSession: agent.name, module: [m.key], sort: 'priority' }),
                        })
                      }
                      sx={{
                        border: 0,
                        font: 'inherit',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        gap: 0.75,
                        alignItems: 'center',
                        px: 1,
                        py: 0.25,
                        borderRadius: 1.5,
                        bgcolor: 'action.hover',
                        fontFamily: 'ui-monospace, Menlo, monospace',
                        fontSize: 12.5,
                        color: 'text.primary',
                        textDecoration: 'none',
                      }}
                    >
                      {m.key}
                      <Box component="b" sx={{ color: 'primary.main' }}>
                        {m.open}
                      </Box>
                    </Box>
                  </HoverTip>
                ))}
              </Box>
            )}
          </Section>
          <Section title={t('agent.doneByDay')}>
            <Box
              sx={{
                display: 'flex',
                gap: 1.5,
                alignItems: 'flex-end',
                height: 72,
              }}
            >
              {days.map((d, i) => (
                // 날은 순서로 정해진다(오래된 날부터 일곱)
                <Box
                  key={i}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.5,
                    fontSize: 11,
                    color: 'text.secondary',
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: d ? 'text.primary' : 'text.disabled',
                    }}
                  >
                    {d}
                  </Box>
                  <Box
                    sx={{
                      width: 18,
                      height: Math.max(3, (d / max) * 40),
                      borderRadius: 1,
                      bgcolor: d ? 'primary.main' : 'action.hover',
                      opacity: d ? 0.75 : 1,
                    }}
                  />
                  {dayjs(office.today)
                    .subtract(days.length - 1 - i, 'day')
                    .format('dd')}
                </Box>
              ))}
            </Box>
          </Section>
          {mates.length > 0 && (
            <Section title={t('agent.mates')} hint={t('agent.matesHint')}>
              {mates.map((m) => (
                <ButtonBase
                  key={m.name}
                  onClick={() => onPick(m.name)}
                  sx={{
                    display: 'flex',
                    width: '100%',
                    justifyContent: 'flex-start',
                    gap: 1.25,
                    py: 0.75,
                    borderRadius: 2,
                    textAlign: 'left',
                  }}
                >
                  <Face src={agentAvatar(castOf(m.name))} size={36} ring={moodColor[m.mood]} />
                  <Box>
                    <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{m.name}</Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('agent.mateLine', { open: m.open, done: m.done7d })}
                    </Typography>
                  </Box>
                </ButtonBase>
              ))}
            </Section>
          )}
        </>
      )}
    </Sheet>
  );
}

export function HumanSheet({
  office,
  human,
  index,
  onClose,
}: {
  slug: string;
  office: ProjectOffice;
  human: OfficeHuman | undefined;
  index: number;
  onClose: () => void;
}) {
  const { t } = useTranslation(['office', 'workspace']);
  const { openList } = useOfficePopups();
  const waiting = human ? human.requirementReview + human.resultReview : 0;
  return (
    <Sheet open={!!human} onClose={onClose} label={human?.person.displayName ?? human?.person.username ?? ''}>
      {human && (
        <>
          <Box sx={{ display: 'flex', gap: 1.75, alignItems: 'center', pr: 4 }}>
            <Box component="img" src={managerArt(index, waiting > 0)} alt="" sx={{ width: 112, flex: 'none' }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800 }}>
                {human.person.displayName ?? human.person.username}
              </Typography>
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                <Dot color={managerColor} />
                {t('office:office.manager')}
                {(human.roles ?? []).includes('project-admin') && ` · ${t('office:human.projectAdmin')}`}
              </Box>
              {human.person.username && (
                <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.5 }}>
                  @{human.person.username}
                </Typography>
              )}
            </Box>
          </Box>
          <Stats
            items={[
              { label: t('office:human.managing'), value: human.managing },
              { label: t('office:human.assigned'), value: human.assigned },
              {
                label: t('office:human.agentsOwned'),
                value: human.agentsOwned,
              },
            ]}
          />
          <Section title={t('office:office.reviewWaiting')}>
            {waiting === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {t('office:human.noWaiting')}
              </Typography>
            ) : (
              <>
                <Typography variant="body2">
                  {t('office:human.requirementReview')} <b>{human.requirementReview}</b> · {t('office:human.resultReview')}{' '}
                  <b>{human.resultReview}</b>
                </Typography>
                {human.waitingSince && (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {t('office:human.waitingSince', {
                      time: fromNow(human.waitingSince),
                    })}
                  </Typography>
                )}
                <Link
                  component="button"
                  type="button"
                  onClick={() =>
                    openList({
                      title: t('office:popup.reviewFor', { name: personName(human.person) }),
                      project: office.project,
                      params: { manager: human.person.id, status: ['REQUIREMENT_REVIEW', 'REVIEW'] },
                    })
                  }
                  sx={{
                    display: 'block',
                    mt: 1,
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  {t('office:human.reviewList')}
                </Link>
              </>
            )}
          </Section>
          {human.managing > 0 && (
            <Link
              component="button"
              type="button"
              onClick={() =>
                openList({
                  title: t('office:popup.managed', { name: personName(human.person) }),
                  project: office.project,
                  params: openOnly({ manager: human.person.id, sort: 'priority' }),
                })
              }
              sx={{
                display: 'inline-block',
                mt: 2,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {t('office:human.managedList')}
            </Link>
          )}
        </>
      )}
    </Sheet>
  );
}

export function ReportSheet({
  open,
  office,
  castOf,
  managerIndex,
  labels,
  onPickAgent,
  onPickHuman,
  onClose,
}: {
  open: boolean;
  office: ProjectOffice;
  castOf: (name: string) => number;
  managerIndex: (id: string) => number;
  labels: Map<string, string>;
  onPickAgent: (name: string) => void;
  onPickHuman: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('office');
  const agents = office.agents ?? [];
  const humans = office.humans ?? [];
  const busy = agents.filter((a) => a.open > 0);
  const total = busy.reduce((n, a) => n + a.open, 0);
  const top = agents.find((a) => a.name === office.overloaded);
  const mate = top ? matesOf(top, agents)[0] : undefined;
  const modules = office.modules ?? [];
  const cellMax = Math.max(1, ...modules.flatMap((m) => Object.values(m.byAgent ?? {})));
  // 칸 툴팁의 유형 이름 — 프로젝트의 유형 목록(없으면 key 그대로)
  const { workspace } = useWorkspace();
  const types = useIssueTypesQuery(workspace.slug, office.project);
  const typeName = (key: string) => types.data?.find((x) => x.key === key)?.name ?? key;
  return (
    <Sheet open={open} onClose={onClose} width={660} label={t('report.title')}>
      <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800 }}>
        {t('report.title')}
      </Typography>
      <Section title={t('report.whoHolds')}>
        <Typography variant="body2" sx={{ mb: 1.25 }}>
          {top ? (
            <>
              <Box component="b" sx={{ color: 'error.main' }}>
                {t('report.overloadLine', {
                  name: top.name,
                  share: top.sharePercent,
                  open: top.open,
                })}
              </Box>
              {mate && ` ${t('report.mateSuggest', { name: mate.name, open: mate.open, done: mate.done7d })}`}
            </>
          ) : (
            t('report.noOverload')
          )}
        </Typography>
        {total > 0 && (
          <Box
            sx={{
              display: 'flex',
              height: 28,
              borderRadius: 2,
              overflow: 'hidden',
              gap: '2px',
            }}
          >
            {busy.map((a) => {
              const hot = a.mood === 'OVERLOADED';
              // 칸 글은 짧은 이름 · 좁으면 비운다 — 올리면 세션 전체 이름 · 몫(일감 #1131)
              return (
                <HoverTip key={a.name} title={`${a.name} · ${a.sharePercent}% (${a.open})`}>
                  <Box
                    sx={{
                      flex: a.open,
                      bgcolor: hot ? officeScene.mood.OVERLOADED : 'action.selected',
                      color: hot ? officeScene.onColor : 'text.secondary',
                      fontSize: 11.5,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      px: 1,
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {a.open / total > 0.12 ? `${labels.get(a.name) ?? a.name} ${a.sharePercent}%` : ''}
                  </Box>
                </HoverTip>
              );
            })}
          </Box>
        )}
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.75 }}>
          {t('report.even', { avg: Math.round(office.averageOpen) })}
          {office.unassignedOpen > 0 && ` · ${t('report.unassigned', { count: office.unassignedOpen })}`}
        </Typography>
      </Section>
      <Section title={t('report.heat')}>
        {modules.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {t('report.noModules')}
          </Typography>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Box
              component="table"
              sx={{
                borderCollapse: 'separate',
                borderSpacing: 3,
                fontSize: 12.5,
              }}
            >
              <thead>
                <tr>
                  <th />
                  {busy.map((a) => (
                    // 머리 이름은 공통 앞부분을 뺀 짧은 이름 — 캐릭터 · 이름에 올리면 에이전트 세션 전체 이름(일감 #1131 — 사용자 「툴팁으로 빠르게」)
                    <HoverTip key={a.name} title={a.name} placement="top">
                      <Box
                        component="th"
                        scope="col"
                        aria-label={a.name}
                        sx={{
                          fontWeight: 600,
                          verticalAlign: 'bottom',
                          px: 0.25,
                          cursor: 'default',
                        }}
                      >
                        <Face src={agentAvatar(castOf(a.name))} size={28} ring={moodColor[a.mood]} />
                        <Box
                          sx={{
                            fontSize: 10.5,
                            color: 'text.secondary',
                            maxWidth: 64,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {labels.get(a.name) ?? a.name}
                        </Box>
                      </Box>
                    </HoverTip>
                  ))}
                  <Box component="th" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    {t('report.all')}
                  </Box>
                </tr>
              </thead>
              <tbody>
                {modules.map((m) => {
                  const who = busy.filter((a) => (m.byAgent?.[a.name] ?? 0) > 0).length;
                  return (
                    <tr key={m.key}>
                      <HoverTip title={m.name}>
                        <Box
                          component="th"
                          scope="row"
                          sx={{
                            textAlign: 'left',
                            fontFamily: 'ui-monospace, Menlo, monospace',
                            fontWeight: 500,
                            pr: 1,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {m.key}
                        </Box>
                      </HoverTip>
                      {busy.map((a) => {
                        const c = m.byAgent?.[a.name] ?? 0;
                        const strength = c ? Math.min(0.9, 0.15 + (c / cellMax) * 0.75) : 0;
                        const cell = (
                          <Box
                            sx={{
                              minWidth: 34,
                              height: 28,
                              borderRadius: 1.5,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              bgcolor: c ? `rgba(${officeScene.heatRgb},${strength.toFixed(2)})` : 'action.hover',
                              color: strength > 0.5 ? officeScene.onColor : 'text.primary',
                            }}
                          >
                            {c || ''}
                          </Box>
                        );
                        // 빈 칸은 툴팁 없음
                        return (
                          <td key={a.name}>
                            {c ? (
                              <HoverTip
                                card
                                placement="top"
                                title={
                                  <CellTip
                                    module={m.key}
                                    agent={a.name}
                                    total={c}
                                    statuses={m.byAgentStatus?.[a.name]}
                                    types={m.byAgentType?.[a.name]}
                                    typeName={typeName}
                                  />
                                }
                              >
                                <Box sx={{ cursor: 'default' }}>{cell}</Box>
                              </HoverTip>
                            ) : (
                              cell
                            )}
                          </td>
                        );
                      })}
                      <Box component="td" sx={{ fontWeight: 800, whiteSpace: 'nowrap', pl: 0.5 }}>
                        {m.open}
                        {who === 1 && m.open >= 10 && (
                          <Box
                            component="span"
                            sx={{
                              ml: 0.75,
                              fontSize: 11,
                              color: 'warning.main',
                            }}
                          >
                            {t('report.solo')}
                          </Box>
                        )}
                      </Box>
                    </tr>
                  );
                })}
              </tbody>
            </Box>
            {office.idleModules > 0 && (
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {t('report.idleModules', { count: office.idleModules })}
              </Typography>
            )}
          </Box>
        )}
      </Section>
      <Section title={t('report.agents')}>
        {agents.map((a) => (
          <ButtonBase
            key={a.name}
            onClick={() => onPickAgent(a.name)}
            sx={{
              display: 'grid',
              gridTemplateColumns: '40px 1fr 96px',
              gap: '2px 12px',
              width: '100%',
              textAlign: 'left',
              alignItems: 'center',
              py: 1,
              px: 1,
              borderRadius: 2,
              bgcolor: a.mood === 'OVERLOADED' ? (th) => alpha(th.palette.error.main, 0.06) : undefined,
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <Box sx={{ gridRow: '1 / 3' }}>
              <Face src={agentAvatar(castOf(a.name))} size={40} ring={moodColor[a.mood]} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {a.name}
              </Typography>
              <MoodLine agent={a} average={office.averageOpen} />
            </Box>
            <Box sx={{ gridRow: '1 / 3', gridColumn: 3 }}>
              <Typography sx={{ fontSize: 15, fontWeight: 800 }}>
                {a.open}
                {a.overdue > 0 && (
                  <Box
                    component="span"
                    sx={{
                      ml: 0.75,
                      fontSize: 11,
                      color: 'error.main',
                      fontWeight: 700,
                    }}
                  >
                    {t('agent.overdue')} {a.overdue}
                  </Box>
                )}
              </Typography>
              <StatusBar counts={a.openByStatus} />
            </Box>
            <Typography
              variant="caption"
              sx={{
                gridColumn: 2,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <NowLine agent={a} />
            </Typography>
          </ButtonBase>
        ))}
      </Section>
      {humans.length > 0 && (
        <Section title={t('report.humans')}>
          {humans.map((h) => {
            const waiting = h.requirementReview + h.resultReview;
            return (
              <ButtonBase
                key={h.person.id}
                onClick={() => onPickHuman(h.person.id)}
                sx={{
                  display: 'flex',
                  width: '100%',
                  justifyContent: 'flex-start',
                  gap: 1.25,
                  py: 0.9,
                  px: 1,
                  borderRadius: 2,
                  textAlign: 'left',
                  '&:hover': { bgcolor: 'action.hover' },
                }}
              >
                <Face src={managerAvatar(managerIndex(h.person.id))} size={40} ring={managerColor} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{h.person.displayName ?? h.person.username}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {t('human.managing')} {h.managing} · {t('human.agentsOwned')} {h.agentsOwned}
                  </Typography>
                </Box>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: waiting ? officeScene.review : 'text.secondary',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {waiting ? `${t('office.reviewWaiting')} ${waiting}` : t('human.noWaiting')}
                </Typography>
              </ButtonBase>
            );
          })}
        </Section>
      )}
    </Sheet>
  );
}
