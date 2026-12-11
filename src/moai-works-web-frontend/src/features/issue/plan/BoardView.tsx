import SearchRounded from '@mui/icons-material/SearchRounded';
import SmartToyOutlined from '@mui/icons-material/SmartToyOutlined';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useSearchParams } from 'react-router';

import { issuePath } from '@/app/routes';
import { useMe } from '@/features/auth/session';
import { canConfirmIssue } from '@/features/issue/issue-form';
import { personName, useIssueTypeName } from '@/features/issue/issue-labels';
import { IssuePriorityChip } from '@/features/issue/IssuePriorityChip';
import { IssueStatusChip } from '@/features/issue/IssueStatusChip';
import { useIssuePlanQuery } from '@/features/issue/queries';
import { StatusReasonDialog } from '@/features/issue/StatusReasonDialog';
import { projectCan } from '@/features/project/queries';
import { issuePriorities, type IssueStatus, type IssueSummary, type ProjectDetail } from '@/shared/api/types';
import { readSetting, storageKeys, writeSetting } from '@/shared/lib/storage';
import { ErrorState, LoadingState } from '@/shared/ui/States';

import {
  boardColumns,
  boardStatuses,
  boardStatusQuery,
  dropKind,
  emptyBoardFilter,
  filterBoard,
  type BoardFilter,
  type DropKind,
} from './board-model';
import { planPalette, tint } from './plan-colors';
import { useEdgeScroll, usePointerDrag, valueAt } from './pointer-drag';
import { usePlanActions } from './use-plan-actions';

type CardSize = 'simple' | 'detail';

/**
 * 칸반 탭 — 열은 상태(열린 상태 여덟 · 완료, 「취소도」를 켜면 취소), 카드를 다른 열에 놓으면 상태가 바뀐다(2026-12-11, 일감 #1020,
 * 목업 docs/design/mockups/kanban-*.html). 종료는 보드에 두지 않는다(사람이 완료를 확인해 닫는 단계). 빈 열은 좁게 접는다 — 그래도 놓을 수 있다.
 * 보류 · 취소 · 확인요청 · 확인요청 되돌리기는 까닭 창을 먼저 연다. 확인완료 두 열은 관리자(또는 project.manage)만 — 아니면 놓을 수 없다고 보인다(판정은 api).
 * 카드 크기는 간단 · 상세 두 가지 — 주소(card)와 내 설정(localStorage)에 남는다.
 */
export function BoardView({ slug, project }: { slug: string; project: ProjectDetail }) {
  const { t } = useTranslation('issue');
  const me = useMe();
  const typeName = useIssueTypeName();
  const [params, setParams] = useSearchParams();
  const card: CardSize = (params.get('card') ?? readSetting(storageKeys.boardCard)) === 'detail' ? 'detail' : 'simple';
  const showCancelled = params.get('cancelled') === '1';
  const setParam = (name: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === null) {
          next.delete(name);
        } else {
          next.set(name, value);
        }
        return next;
      },
      { replace: true },
    );
  const status = useMemo(() => boardStatusQuery(showCancelled), [showCancelled]);
  const query = useIssuePlanQuery(slug, project.key, status);
  const actions = usePlanActions(slug);
  const canEdit = project.status === 'ACTIVE' && projectCan(project, 'issue.edit');
  const [filter, setFilter] = useState<BoardFilter>(emptyBoardFilter);
  const [drag, setDrag] = useState<{ number: number; x: number; y: number; dx: number; dy: number; over: IssueStatus | null } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  useEdgeScroll(boardRef, drag ? drag.x : null);
  const [asking, setAsking] = useState<{ item: IssueSummary; to: IssueStatus } | null>(null);
  /** 저장하는 동안 미리 옮겨 보이는 카드 — 저장할 때의 목록(base)이 아직 보일 때만. 새 목록이 오면 저절로 쓰지 않는다 */
  const [movedState, setMoved] = useState<{ number: number; to: IssueStatus; base: unknown } | null>(null);
  const moved = movedState && movedState.base === query.data ? movedState : null;

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const shown = useMemo(
    () => filterBoard(items, filter).map((i) => (moved?.number === i.number ? { ...i, status: moved.to } : i)),
    [items, filter, moved],
  );
  const statuses = boardStatuses(showCancelled);
  const columns = boardColumns(shown, statuses);
  const byNumber = useMemo(() => new Map(items.map((i) => [i.number, i])), [items]);
  const kindFor = (item: IssueSummary, to: IssueStatus): DropKind =>
    dropKind(item.status, to, canConfirmIssue(item, me.id, project.myPermissions));

  const save = (item: IssueSummary, to: IssueStatus, notes?: string) => {
    setMoved({ number: item.number, to, base: query.data });
    return actions.update(item.number, { rowVersion: item.rowVersion, status: to, ...(notes ? { notes } : {}) }).then((ok) => {
      if (!ok) {
        setMoved(null);
      }
      return ok;
    });
  };

  const cardDrag = usePointerDrag<number>({
    onStart: (number, at) => setDrag({ number, x: at.x, y: at.y, dx: at.dx, dy: at.dy, over: null }),
    onMove: (number, at) =>
      setDrag({ number, x: at.x, y: at.y, dx: at.dx, dy: at.dy, over: (valueAt(at.x, at.y, 'data-board-col') as IssueStatus | null) ?? null }),
    onEnd: (number, at, cancelled) => {
      setDrag(null);
      const to = valueAt(at.x, at.y, 'data-board-col') as IssueStatus | null;
      const item = byNumber.get(number);
      if (cancelled || !to || !item) {
        return;
      }
      switch (kindFor(item, to)) {
        case 'ok':
          void save(item, to);
          break;
        case 'reason':
          setAsking({ item, to });
          break;
        default:
          break;
      }
    },
  });

  if (query.isPending) {
    return <LoadingState />;
  }
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  }

  const types = [...new Set(items.map((i) => i.type))].sort();
  const people = [...new Map(items.flatMap((i) => (i.assignee ? [[i.assignee.id, i.assignee] as const] : []))).values()];
  const modules = [...new Map(items.flatMap((i) => i.modules.map((m) => [m.key, m] as const))).values()];
  const dragging = drag ? byNumber.get(drag.number) : undefined;

  return (
    <Box>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
        <TextField
          size="small"
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
          placeholder={t('plan.search')}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': t('plan.search') } }}
          sx={{ width: { xs: '100%', sm: 220 } }}
        />
        <FilterSelect label={t('plan.board.type')} value={filter.type} onChange={(type) => setFilter({ ...filter, type })} options={types.map((k) => ({ value: k, label: typeName(k) }))} />
        <FilterSelect
          label={t('plan.board.assignee')}
          value={filter.assignee}
          onChange={(assignee) => setFilter({ ...filter, assignee })}
          options={[{ value: 'none', label: t('plan.board.noAssignee') }, ...people.map((p) => ({ value: p.id, label: personName(p) ?? p.id }))]}
        />
        <FilterSelect
          label={t('plan.board.priority')}
          value={filter.priority}
          onChange={(priority) => setFilter({ ...filter, priority })}
          options={issuePriorities.map((k) => ({ value: k, label: t(`priority.${k}`) }))}
        />
        {modules.length > 0 && (
          <FilterSelect label={t('plan.board.module')} value={filter.module} onChange={(module) => setFilter({ ...filter, module })} options={modules.map((m) => ({ value: m.key, label: m.name }))} />
        )}
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
          {t('plan.board.card')}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={card}
          onChange={(_, v: CardSize | null) => {
            if (v) {
              writeSetting(storageKeys.boardCard, v);
              setParam('card', v);
            }
          }}
          aria-label={t('plan.board.card')}
        >
          <ToggleButton value="simple" sx={{ px: 1.5 }}>
            {t('plan.board.simple')}
          </ToggleButton>
          <ToggleButton value="detail" sx={{ px: 1.5 }}>
            {t('plan.board.detail')}
          </ToggleButton>
        </ToggleButtonGroup>
        <FormControlLabel control={<Switch checked={showCancelled} onChange={(e) => setParam('cancelled', e.target.checked ? '1' : null)} />} label={t('plan.board.cancelled')} />
      </Stack>
      {query.data.truncated && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {t('plan.truncated', { shown: items.length, total: query.data.total })}
        </Alert>
      )}
      <Box
        ref={boardRef}
        sx={{
          display: 'flex',
          gap: 1.5,
          alignItems: 'flex-start',
          overflowX: 'auto',
          pb: 1.5,
          // 끄는 동안은 스냅을 끈다 — 가장자리 자동 밀기를 스냅이 제자리로 되돌리지 않게
          scrollSnapType: { xs: drag ? 'none' : 'x mandatory', md: 'none' },
          opacity: actions.busy ? 0.85 : 1,
        }}
      >
        {columns.map(({ status: colStatus, items: colItems }) => {
          const over = drag?.over === colStatus && dragging ? kindFor(dragging, colStatus) : null;
          const tone = over === 'ok' || over === 'reason' ? 'primary' : over === 'blocked' ? 'error' : null;
          const folded = colItems.length === 0 && !(drag && dragging);
          return (
            <Box
              key={colStatus}
              data-board-col={colStatus}
              sx={{
                width: folded ? 44 : { xs: '82vw', sm: 264 },
                flexShrink: 0,
                minHeight: 360,
                borderRadius: 2.5,
                backgroundColor: (theme) => (tone ? tint(theme, tone, 0.08) : planPalette(theme).background.subtle),
                outline: tone ? 2 : 0,
                outlineColor: tone ? `${tone}.main` : undefined,
                p: folded ? 0 : 1.25,
                scrollSnapAlign: 'start',
                transition: 'width .15s',
              }}
            >
              {folded ? (
                <Typography variant="caption" sx={{ display: 'block', writingMode: 'vertical-rl', mx: 'auto', mt: 1.5, fontWeight: 700, color: 'text.secondary', letterSpacing: 1 }}>
                  {t(`status.${colStatus}`)} 0
                </Typography>
              ) : (
                <>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.25, px: 0.5 }}>
                    <IssueStatusChip status={colStatus} />
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      {colItems.length}
                    </Typography>
                  </Stack>
                  {over === 'blocked' && (
                    <Typography variant="caption" sx={{ display: 'block', color: 'error.main', fontWeight: 700, mb: 1, px: 0.5 }}>
                      {t('plan.board.managerOnly')}
                    </Typography>
                  )}
                  <Stack spacing={1}>
                    {colItems.map((item) => (
                      <BoardCard
                        key={item.number}
                        slug={slug}
                        item={item}
                        size={card}
                        typeName={typeName(item.type)}
                        ghost={drag?.number === item.number}
                        dragProps={canEdit ? cardDrag(item.number) : undefined}
                      />
                    ))}
                    {over && over !== 'blocked' && drag && dragging?.status !== colStatus && (
                      <Box sx={{ height: card === 'detail' ? 120 : 44, border: 2, borderStyle: 'dashed', borderColor: 'primary.main', borderRadius: 2, display: 'grid', placeItems: 'center', typography: 'caption', fontWeight: 700, color: 'primary.main' }}>
                        {t('plan.board.dropHere', { status: t(`status.${colStatus}`) })}
                      </Box>
                    )}
                  </Stack>
                </>
              )}
            </Box>
          );
        })}
      </Box>

      {/* 끄는 카드 — 손가락 · 마우스를 따라간다 */}
      {drag && dragging && (
        <Box sx={{ position: 'fixed', left: drag.x - 40, top: drag.y - 20, width: 250, zIndex: (theme) => theme.zIndex.tooltip, pointerEvents: 'none', transform: 'rotate(2deg)' }}>
          <BoardCard slug={slug} item={dragging} size={card} typeName={typeName(dragging.type)} lifted />
        </Box>
      )}

      {asking && (
        <StatusReasonDialog
          status={asking.to}
          from={asking.item.status}
          busy={actions.busy}
          onClose={() => setAsking(null)}
          onSubmit={(reason) => {
            const { item, to } = asking;
            void save(item, to, reason).then((ok) => ok && setAsking(null));
          }}
        />
      )}
    </Box>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const { t } = useTranslation('issue');
  return (
    <TextField
      select
      size="small"
      fullWidth={false}
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      sx={{ width: { xs: 'calc(50% - 4px)', sm: 150 } }}
    >
      <MenuItem value="">{t('plan.board.all')}</MenuItem>
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** 카드 — 간단(우선순위 점 · 번호 · 제목 한 줄 · 담당자)과 상세(유형 · 우선순위 · 제목 두 줄 · 기한 · 모듈 · 하위 · 시간 · 에이전트 세션 · 담당자) */
function BoardCard({ slug, item, size, typeName, ghost = false, lifted = false, dragProps }: {
  slug: string;
  item: IssueSummary;
  size: CardSize;
  typeName: string;
  ghost?: boolean;
  lifted?: boolean;
  dragProps?: ReturnType<ReturnType<typeof usePointerDrag<number>>>;
}) {
  const { t } = useTranslation('issue');
  const who = personName(item.assignee);
  const avatar = who ? (
    <Tooltip title={who}>
      <Avatar sx={{ width: 24, height: 24, fontSize: 11, fontWeight: 800, bgcolor: 'primary.main', flexShrink: 0 }}>{who.slice(0, 1)}</Avatar>
    </Tooltip>
  ) : null;
  const urgent = item.priority === 'URGENT' || item.priority === 'HIGH';
  return (
    <Paper
      component={RouterLink}
      to={issuePath(slug, item.number)}
      variant="outlined"
      {...dragProps}
      sx={{
        display: 'block',
        p: size === 'detail' ? 1.5 : 1.25,
        borderRadius: 2,
        textDecoration: 'none',
        color: 'text.primary',
        cursor: dragProps ? 'grab' : 'pointer',
        touchAction: 'pan-x pan-y',
        opacity: ghost ? 0.35 : 1,
        borderStyle: ghost ? 'dashed' : 'solid',
        boxShadow: lifted ? 8 : undefined,
        borderColor: lifted ? 'primary.main' : undefined,
        '&:hover': { borderColor: 'primary.main' },
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {size === 'simple' ? (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          {urgent && <Box aria-label={t(`priority.${item.priority}`)} sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: item.priority === 'URGENT' ? 'error.main' : 'warning.main', flexShrink: 0 }} />}
          <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary', flexShrink: 0 }}>
            #{item.number}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {item.title}
          </Typography>
          {avatar}
        </Stack>
      ) : (
        <>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Chip size="small" label={typeName} />
            <IssuePriorityChip priority={item.priority} />
            <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary', ml: 'auto !important' }}>
              #{item.number}
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ fontWeight: 700, my: 1, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.45 }}>
            {item.title}
          </Typography>
          {(item.dueDate || item.modules.length > 0) && (
            <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
              {item.dueDate && (
                <Typography variant="caption" sx={{ fontWeight: item.overdue ? 800 : 600, color: item.overdue ? 'error.main' : 'text.secondary' }}>
                  {item.overdue ? t('plan.board.overdue', { date: item.dueDate.slice(5) }) : t('plan.board.due', { date: item.dueDate.slice(5) })}
                </Typography>
              )}
              {item.modules.map((m) => (
                <Chip key={m.key} size="small" variant="outlined" label={m.name} sx={{ height: 20, fontSize: 11 }} />
              ))}
            </Stack>
          )}
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'text.secondary' }}>
            <Typography variant="caption">
              {[
                item.childCount > 0 ? t('plan.board.children', { count: item.childCount }) : null,
                item.estimatedHours !== null || item.spentHours > 0
                  ? t('plan.board.hours', { spent: item.spentHours, estimated: item.estimatedHours ?? '–' })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            {item.agentSession && (
              <Chip size="small" icon={<SmartToyOutlined />} label={item.agentSession} sx={{ height: 20, fontSize: 11, maxWidth: 120 }} />
            )}
            <Box sx={{ flex: 1 }} />
            {avatar}
          </Stack>
        </>
      )}
    </Paper>
  );
}
