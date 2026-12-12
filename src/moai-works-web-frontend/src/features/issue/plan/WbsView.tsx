import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import DragIndicatorRounded from '@mui/icons-material/DragIndicatorRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTheme, type Theme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { issuePath } from '@/app/routes';
import { IssueStatusChip } from '@/features/issue/IssueStatusChip';
import { useIssuePlanQuery } from '@/features/issue/queries';
import { todayIso } from '@/features/issue/work-hours';
import { projectCan } from '@/features/project/queries';
import type { IssuePlanLink, IssueStatus, IssueSummary, ProjectDetail } from '@/shared/api/types';
import { issueStatusTone } from '@/shared/lib/labels';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { HoverTip } from '@/shared/ui/HoverTip';

import { planPalette, textTint, tint } from './plan-colors';
import { usePointerDrag, valueAt, type DragPoint } from './pointer-drag';
import { usePlanActions } from './use-plan-actions';
import {
  axisRange,
  barOf,
  canNestUnder,
  dateOf,
  datePatch,
  dayOf,
  dayWidth,
  draggedDates,
  lateLink,
  linked,
  linkOf,
  summarySpan,
  wbsRows,
  weekdayOf,
  type BarDragMode,
  type LinkChoice,
  type WbsBar,
  type WbsScale,
} from './wbs-model';

const ROW = 40;
const HEAD = 48;

type Drag =
  | { kind: 'bar'; number: number; mode: BarDragMode; from: { start: number; end: number }; delta: number }
  | { kind: 'link'; from: number; x: number; y: number; gx: number; gy: number; over: number | null }
  | { kind: 'row'; number: number; x: number; y: number; over: number | 'top' | null };

type BarDragData = { number: number; mode: BarDragMode; from: { start: number; end: number } } | { number: number; mode: 'create'; from: null };

/** 막대 색 — 상태 칩과 같은 색 묶음(채운 막대) */
function barColors(theme: Theme, status: IssueStatus): { bg: string; fg: string; border?: string; striped?: boolean } {
  const p = planPalette(theme);
  switch (issueStatusTone(status)) {
    case 'info':
      return { bg: p.info.main, fg: p.info.contrastText };
    case 'warning':
      return { bg: p.warning.main, fg: p.warning.contrastText };
    case 'secondary':
      return { bg: p.secondary.main, fg: p.secondary.contrastText };
    case 'success':
      return { bg: p.success.main, fg: p.success.contrastText };
    case 'review':
      return { bg: tint(theme, 'info', 0.18), fg: p.info.main, border: p.info.main };
    case 'confirmed':
      return { bg: tint(theme, 'success', 0.18), fg: p.success.main, border: p.success.main };
    case 'paused':
      return { bg: p.background.subtle, fg: p.text.secondary, border: p.divider, striped: true };
    default:
      return { bg: p.action.disabledBackground, fg: p.text.secondary };
  }
}

/**
 * WBS(간트) 탭 — 왼쪽은 하위 구조대로 들여 쓴 일감 줄, 오른쪽은 날짜 축 위의 막대(2026-12-11, 일감 #1019, 목업 docs/design/mockups/wbs.html).
 * 끌기: 막대 가운데(두 날짜 함께) · 양 끝(한쪽) · 기한 ◆ · 날짜 없는 줄(새 기간) · 끝 점을 다른 막대로(선행 · 후행 · 관련) · 줄의 손잡이를 다른 줄로(하위로).
 * 선 · 화살표를 누르면 연결을 푼다. 고칠 권한(issue.edit)이 없거나 보관한 프로젝트면 손잡이를 그리지 않는다(가리기만 — 판정은 api).
 * 앞 일감을 옮겨도 뒤 일감 날짜는 밀지 않는다 — 앞이 뒤 시작보다 늦게 끝나면 화살표를 경고색으로 그린다.
 */
export function WbsView({ slug, project }: { slug: string; project: ProjectDetail }) {
  const { t } = useTranslation('issue');
  const theme = useTheme();
  const navigate = useNavigate();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const [params, setParams] = useSearchParams();
  const scale: WbsScale = params.get('scale') === 'week' ? 'week' : params.get('scale') === 'month' ? 'month' : 'day';
  const showClosed = params.get('closed') === '1';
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
  const status = useMemo(() => (showClosed ? ['open', 'closed'] : ['open']), [showClosed]);
  const query = useIssuePlanQuery(slug, project.key, status);
  const actions = usePlanActions(slug);
  const canEdit = project.status === 'ACTIVE' && projectCan(project, 'issue.edit');
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [linkMenu, setLinkMenu] = useState<{ from: number; to: number; x: number; y: number } | null>(null);
  const [unlinkMenu, setUnlinkMenu] = useState<{ link: IssuePlanLink; x: number; y: number } | null>(null);
  /** 저장하는 동안 옮긴 자리에 보이는 막대 — 저장할 때의 목록(base)이 아직 보일 때만. 새 목록이 오면 저절로 쓰지 않는다 */
  const [savingState, setSaving] = useState<{ number: number; mode: BarDragMode; dates: { start: number; end: number }; base: unknown } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const links = useMemo(() => query.data?.links ?? [], [query.data]);
  const today = dayOf(todayIso());
  const axis = useMemo(() => axisRange(items, today), [items, today]);
  const dw = dayWidth[scale];
  const days = axis.end - axis.start + 1;
  const width = days * dw;
  const leftWidth = desktop ? 380 : 150;

  const keep = useMemo(() => {
    const text = q.trim().toLowerCase();
    if (text === '') {
      return undefined;
    }
    const number = /^#?(\d+)$/.exec(text)?.[1];
    return new Set(items.filter((i) => (number ? String(i.number) === number : i.title.toLowerCase().includes(text))).map((i) => i.number));
  }, [items, q]);
  const rows = useMemo(() => wbsRows(items, collapsed, keep), [items, collapsed, keep]);
  const rowIndex = useMemo(() => new Map(rows.map((r, i) => [r.item.number, i])), [rows]);
  const bars = useMemo(() => new Map(items.map((i) => [i.number, barOf(i)])), [items]);

  // 처음 열 때 · 단위를 바꿀 때 오늘이 보이게(왼쪽 3분의 1쯤)
  const scrollToToday = () => {
    const el = scrollRef.current;
    if (el) {
      el.scrollLeft = Math.max(0, (today - axis.start) * dw - el.clientWidth / 3);
    }
  };
  const ready = query.data !== undefined;
  useLayoutEffect(scrollToToday, [ready, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  const saving = savingState && savingState.base === query.data ? savingState : null;

  /** 화면 x → 그 날(날 수) */
  const dayAtX = (clientX: number) => {
    const rect = gridRef.current?.getBoundingClientRect();
    return rect ? axis.start + Math.floor((clientX - rect.left) / dw) : today;
  };

  const barDrag = usePointerDrag<BarDragData>({
    onStart: (data, at) => {
      if (data.mode === 'create') {
        const day = dayAtX(at.x - at.dx);
        setDrag({ kind: 'bar', number: data.number, mode: 'create', from: { start: day, end: day }, delta: 0 });
      } else {
        setDrag({ kind: 'bar', number: data.number, mode: data.mode, from: data.from, delta: 0 });
      }
    },
    onMove: (_, at) => setDrag((d) => (d?.kind === 'bar' ? { ...d, delta: Math.round(at.dx / dw) } : d)),
    onEnd: (data, at, cancelled) => {
      setDrag(null);
      const item = items.find((i) => i.number === data.number);
      if (cancelled || !item) {
        return;
      }
      const from = data.mode === 'create' ? { start: dayAtX(at.x - at.dx), end: dayAtX(at.x - at.dx) } : data.from;
      const delta = Math.round(at.dx / dw);
      if (delta === 0 && data.mode !== 'create') {
        return;
      }
      const dates = draggedDates(data.mode, from, delta);
      setSaving({ number: item.number, mode: data.mode, dates, base: query.data });
      void actions.update(item.number, { rowVersion: item.rowVersion, ...datePatch(data.mode, dates) }).then((ok) => {
        if (!ok) {
          setSaving(null);
        }
      });
    },
  });

  /** 화면 점 → 막대 판 안의 자리(고무줄을 그린다). 끄는 동안 이벤트에서 재서 그리기 중에 ref 를 읽지 않는다 */
  const gridPoint = (at: DragPoint) => {
    const rect = gridRef.current?.getBoundingClientRect();
    return { gx: at.x - (rect?.left ?? 0), gy: at.y - (rect?.top ?? 0) };
  };
  const linkDrag = usePointerDrag<number>({
    onStart: (from, at) => setDrag({ kind: 'link', from, x: at.x, y: at.y, ...gridPoint(at), over: null }),
    onMove: (from, at) => {
      const over = Number(valueAt(at.x, at.y, 'data-wbs-bar')) || null;
      setDrag({ kind: 'link', from, x: at.x, y: at.y, ...gridPoint(at), over: over === from ? null : over });
    },
    onEnd: (from, at, cancelled) => {
      setDrag(null);
      const to = Number(valueAt(at.x, at.y, 'data-wbs-bar')) || null;
      if (!cancelled && to !== null && to !== from) {
        setLinkMenu({ from, to, x: at.x, y: at.y });
      }
    },
  });

  const rowAt = (at: DragPoint): number | 'top' | null => {
    if (valueAt(at.x, at.y, 'data-wbs-top') !== null) {
      return 'top';
    }
    return Number(valueAt(at.x, at.y, 'data-wbs-row')) || null;
  };
  const rowDrag = usePointerDrag<number>({
    onStart: (number, at) => setDrag({ kind: 'row', number, x: at.x, y: at.y, over: null }),
    onMove: (number, at) => setDrag({ kind: 'row', number, x: at.x, y: at.y, over: rowAt(at) }),
    onEnd: (number, at, cancelled) => {
      setDrag(null);
      const over = rowAt(at);
      const item = items.find((i) => i.number === number);
      if (cancelled || over === null || !item) {
        return;
      }
      const parent = over === 'top' ? null : over;
      if (canNestUnder(number, parent, items)) {
        void actions.update(number, { rowVersion: item.rowVersion, parent });
      }
    },
  });

  const chooseLink = (choice: LinkChoice) => {
    if (!linkMenu) {
      return;
    }
    const { source, target, type } = linkOf(linkMenu.from, linkMenu.to, choice);
    setLinkMenu(null);
    void actions.link(source, target, type);
  };

  if (query.isPending) {
    return <LoadingState />;
  }
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  }

  /** 지금 그릴 막대 — 끄는 중 · 저장 중이면 옮긴 자리 */
  const shownBar = (item: IssueSummary): WbsBar => {
    const moving =
      drag?.kind === 'bar' && drag.number === item.number
        ? { mode: drag.mode, dates: draggedDates(drag.mode, drag.from, drag.delta) }
        : saving?.number === item.number
          ? { mode: saving.mode, dates: saving.dates }
          : null;
    if (moving) {
      return moving.mode === 'due' ? { kind: 'due', day: moving.dates.start } : { kind: 'range', ...moving.dates };
    }
    return bars.get(item.number) ?? { kind: 'none' };
  };
  const x = (day: number) => (day - axis.start) * dw;
  const rowY = (number: number) => {
    const i = rowIndex.get(number);
    return i === undefined ? null : i * ROW + ROW / 2;
  };
  const toggle = (number: number) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(number)) {
        next.add(number);
      }
      return next;
    });
  const parentsWithChildren = items.filter((i) => items.some((c) => c.parent === i.number)).map((i) => i.number);
  const allCollapsed = parentsWithChildren.length > 0 && parentsWithChildren.every((n) => collapsed.has(n));

  // 날짜 머리 — 단위에 맞게 칸 글자를 적는다
  const head: ReactNode[] = [];
  const shade: ReactNode[] = [];
  for (let day = axis.start; day <= axis.end; day++) {
    const wd = weekdayOf(day);
    const date = dateOf(day);
    const left = x(day);
    if (wd === 1 && scale !== 'month') {
      head.push(
        <Typography key={`w${day}`} variant="caption" sx={{ position: 'absolute', left: left + 4, top: 4, fontWeight: 700, color: 'text.secondary', whiteSpace: 'nowrap' }}>
          {t('plan.wbs.weekOf', { month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) })}
        </Typography>,
      );
    }
    if (date.endsWith('-01') && scale === 'month') {
      head.push(
        <Typography key={`m${day}`} variant="caption" sx={{ position: 'absolute', left: left + 4, top: 4, fontWeight: 700, color: 'text.secondary', whiteSpace: 'nowrap' }}>
          {t('plan.wbs.monthOf', { year: date.slice(0, 4), month: Number(date.slice(5, 7)) })}
        </Typography>,
      );
    }
    if (scale === 'day') {
      head.push(
        <Typography
          key={`d${day}`}
          variant="caption"
          sx={{ position: 'absolute', left, top: 26, width: dw, textAlign: 'center', fontWeight: day === today ? 800 : 500, color: day === today ? 'error.main' : wd === 0 || wd === 6 ? 'text.disabled' : 'text.secondary' }}
        >
          {Number(date.slice(8, 10))}
        </Typography>,
      );
    } else if (scale === 'week' && wd === 1) {
      head.push(<Box key={`t${day}`} sx={{ position: 'absolute', left, top: 30, width: '1px', height: 14, bgcolor: 'divider' }} />);
    }
    if ((wd === 0 || wd === 6) && scale !== 'month') {
      shade.push(<Box key={`s${day}`} sx={{ position: 'absolute', left, top: 0, width: dw, height: '100%', bgcolor: 'background.subtle', opacity: 0.6 }} />);
    }
  }

  const lineColor = planPalette(theme).text.secondary;
  const lateColor = planPalette(theme).error.main;
  const dragColor = planPalette(theme).primary.main;

  // 연결선 — 선행은 앞 막대 끝에서 뒤 막대 시작으로 꺾인 화살표, 관련은 점선. 두 줄이 다 보일 때만
  const linkPaths = links.flatMap((link) => {
    const ya = rowY(link.source);
    const yb = rowY(link.target);
    const a = itemsBar(link.source);
    const b = itemsBar(link.target);
    if (ya === null || yb === null || a.kind === 'none' || b.kind === 'none') {
      return [];
    }
    const aEnd = a.kind === 'range' ? x(a.end + 1) : x(a.day) + dw / 2 + 8;
    const aStart = a.kind === 'range' ? x(a.start) : x(a.day) + dw / 2 - 8;
    const bStart = b.kind === 'range' ? x(b.start) : x(b.day) + dw / 2 - 8;
    const late = lateLink(link, bars);
    // 선행 — 뒤 막대 앞에 틈이 있으면 꺾어 바로, 없으면(붙었거나 거꾸로) 두 줄 사이 경계로 돌아 뒤 막대 앞으로 들어간다
    const roomy = bStart - 10 >= aEnd + 8;
    const between = yb + (ya < yb ? -ROW / 2 : ROW / 2);
    const d =
      link.type !== 'PRECEDES'
        ? `M${aStart} ${ya} C${aStart - 40} ${ya}, ${bStart - 40} ${yb}, ${bStart} ${yb}`
        : roomy || ya === yb
          ? `M${aEnd} ${ya} H${Math.max(aEnd + 8, bStart - 10)} V${yb} H${bStart - 2}`
          : `M${aEnd} ${ya} H${aEnd + 8} V${between} H${bStart - 10} V${yb} H${bStart - 2}`;
    const stroke = late ? lateColor : lineColor;
    return [
      <g key={link.id}>
        <path d={d} fill="none" style={{ stroke }} strokeWidth={1.5} strokeDasharray={link.type === 'PRECEDES' ? undefined : '4 4'} markerEnd={link.type === 'PRECEDES' ? `url(#wbs-arrow${late ? '-late' : ''})` : undefined} />
        {canEdit && (
          <HoverTip title={drag ? '' : t('plan.wbs.linkTitle', { source: link.source, target: link.target, type: t(`links.type.${link.type}`) })} followCursor>
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth={12}
              style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
              onClick={(e) => setUnlinkMenu({ link, x: e.clientX, y: e.clientY })}
            />
          </HoverTip>
        )}
      </g>,
    ];
  });
  function itemsBar(number: number): WbsBar {
    const item = items.find((i) => i.number === number);
    return item ? shownBar(item) : { kind: 'none' };
  }

  // 끝 점을 끄는 중의 고무줄
  let rubber: ReactNode = null;
  if (drag?.kind === 'link') {
    const fromBar = itemsBar(drag.from);
    const fy = rowY(drag.from);
    if (fy !== null && fromBar.kind !== 'none') {
      const fx = fromBar.kind === 'range' ? x(fromBar.end + 1) + 8 : x(fromBar.day) + dw / 2;
      rubber = <path d={`M${fx} ${fy} L${drag.gx} ${drag.gy}`} style={{ stroke: dragColor }} strokeWidth={2} strokeDasharray="5 4" fill="none" />;
    }
  }

  const draggingRow = drag?.kind === 'row' ? drag : null;
  const rowDropOk = (target: number | 'top') => draggingRow !== null && canNestUnder(draggingRow.number, target === 'top' ? null : target, items);

  const moveLabel =
    drag?.kind === 'bar' && drag.mode !== 'create'
      ? (() => {
          const d = draggedDates(drag.mode, drag.from, drag.delta);
          return drag.mode === 'due'
            ? t('plan.wbs.dueTo', { date: dateOf(d.start).slice(5) })
            : t('plan.wbs.rangeTo', { start: dateOf(d.start).slice(5), end: dateOf(d.end).slice(5), days: drag.delta > 0 ? `+${drag.delta}` : String(drag.delta) });
        })()
      : drag?.kind === 'bar'
        ? (() => {
            const d = draggedDates('create', drag.from, drag.delta);
            return t('plan.wbs.rangeNew', { start: dateOf(d.start).slice(5), end: dateOf(d.end).slice(5) });
          })()
        : null;

  return (
    <Box>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
        <TextField
          size="small"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('plan.search')}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': t('plan.search') } }}
          sx={{ width: { xs: '100%', sm: 220 } }}
        />
        <ToggleButtonGroup size="small" exclusive value={scale} onChange={(_, v: WbsScale | null) => v && setParam('scale', v === 'day' ? null : v)} aria-label={t('plan.wbs.scale')}>
          {(['day', 'week', 'month'] as const).map((s) => (
            <ToggleButton key={s} value={s} sx={{ px: 1.5 }}>
              {t(`plan.wbs.scales.${s}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button size="small" variant="outlined" onClick={scrollToToday}>
          {t('plan.wbs.today')}
        </Button>
        <FormControlLabel control={<Switch checked={showClosed} onChange={(e) => setParam('closed', e.target.checked ? '1' : null)} />} label={t('plan.wbs.closed')} />
        {parentsWithChildren.length > 0 && (
          <Button size="small" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(parentsWithChildren))}>
            {allCollapsed ? t('plan.wbs.expandAll') : t('plan.wbs.collapseAll')}
          </Button>
        )}
      </Stack>
      {desktop && (
        <Stack direction="row" useFlexGap spacing={2} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 1.5, color: 'text.secondary' }}>
          <Legend icon={<svg width="34" height="10" aria-hidden><path d="M0 5H26" style={{ stroke: lineColor }} strokeWidth="1.5" /><path d="M26 1L34 5L26 9z" style={{ fill: lineColor }} /></svg>} text={t('plan.wbs.legendPrecedes')} />
          <Legend icon={<svg width="34" height="10" aria-hidden><path d="M0 5H34" style={{ stroke: lineColor }} strokeWidth="1.5" strokeDasharray="4 4" /></svg>} text={t('plan.wbs.legendRelates')} />
          <Legend icon={<svg width="34" height="10" aria-hidden><path d="M0 5H26" style={{ stroke: lateColor }} strokeWidth="1.5" /><path d="M26 1L34 5L26 9z" style={{ fill: lateColor }} /></svg>} text={t('plan.wbs.legendLate')} />
          <Legend icon={<Box sx={{ width: 28, height: 8, bgcolor: 'text.primary', borderRadius: 0.5 }} />} text={t('plan.wbs.legendSummary')} />
          <Legend icon={<Box sx={{ width: 11, height: 11, bgcolor: 'warning.main', transform: 'rotate(45deg)', borderRadius: 0.5 }} />} text={t('plan.wbs.legendDue')} />
          {canEdit && <Typography variant="caption">{t('plan.wbs.hint')}</Typography>}
        </Stack>
      )}
      {query.data.truncated && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {t('plan.truncated', { shown: items.length, total: query.data.total })}
        </Alert>
      )}
      {rows.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>
          {keep ? t('plan.noMatch') : t('plan.wbs.empty')}
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ display: 'flex', overflow: 'hidden', position: 'relative', opacity: actions.busy ? 0.85 : 1 }}>
          {/* 왼쪽 — 일감 줄. 손잡이를 다른 줄에 놓으면 그 아래로, 머리에 놓으면 맨 위로 */}
          <Box sx={{ width: leftWidth, flexShrink: 0, borderRight: 1, borderColor: 'divider' }}>
            <Box
              data-wbs-top=""
              sx={{
                height: HEAD,
                display: 'flex',
                alignItems: 'center',
                px: 1.5,
                borderBottom: 1,
                borderColor: 'divider',
                bgcolor: draggingRow ? (draggingRow.over === 'top' && rowDropOk('top') ? 'primary.light' : 'background.subtle') : 'background.subtle',
                outline: draggingRow?.over === 'top' && rowDropOk('top') ? 2 : 0,
                outlineColor: 'primary.main',
                outlineOffset: -2,
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 700, color: draggingRow ? 'primary.main' : 'text.secondary' }}>
                {draggingRow ? t('plan.wbs.toTop') : t('plan.wbs.head')}
              </Typography>
            </Box>
            {rows.map(({ item, depth, hasChildren }) => {
              const target = draggingRow && draggingRow.over === item.number;
              const ok = target && rowDropOk(item.number);
              return (
                <Box
                  key={item.number}
                  data-wbs-row={item.number}
                  sx={{
                    height: ROW,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    pl: 0.5,
                    pr: 1,
                    borderBottom: 1,
                    borderColor: 'divider',
                    opacity: draggingRow?.number === item.number ? 0.45 : 1,
                    bgcolor: ok ? 'primary.light' : undefined,
                    outline: target ? 2 : 0,
                    outlineColor: ok ? 'primary.main' : 'error.main',
                    outlineOffset: -2,
                  }}
                >
                  {canEdit ? (
                    <Box
                      {...rowDrag(item.number)}
                      role="button"
                      aria-label={t('plan.wbs.dragRow', { number: item.number })}
                      sx={{ display: 'flex', color: 'text.disabled', cursor: 'grab', touchAction: 'pan-y', flexShrink: 0 }}
                    >
                      <DragIndicatorRounded fontSize="small" />
                    </Box>
                  ) : (
                    <Box sx={{ width: 4 }} />
                  )}
                  <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary', width: 44, flexShrink: 0 }}>
                    #{item.number}
                  </Typography>
                  <Box sx={{ pl: desktop ? depth * 2 : depth, display: 'flex', alignItems: 'center', minWidth: 0, flex: 1 }}>
                    {hasChildren ? (
                      <IconButton size="small" onClick={() => toggle(item.number)} aria-label={collapsed.has(item.number) ? t('plan.wbs.expand') : t('plan.wbs.collapse')} sx={{ p: 0.25, mr: 0.25 }}>
                        {collapsed.has(item.number) ? <ChevronRightRounded fontSize="small" /> : <ExpandMoreRounded fontSize="small" />}
                      </IconButton>
                    ) : null}
                    <HoverTip title={item.title}>
                      <Typography
                        variant="body2"
                        onClick={() => void navigate(issuePath(slug, item.number))}
                        sx={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                      >
                        {item.title}
                      </Typography>
                    </HoverTip>
                  </Box>
                  {desktop && <IssueStatusChip status={item.status} />}
                </Box>
              );
            })}
          </Box>

          {/* 오른쪽 — 날짜 축 · 막대 · 연결선. 가로로 민다 */}
          <Box ref={scrollRef} sx={{ flex: 1, overflowX: 'auto', overflowY: 'hidden' }}>
            <Box sx={{ position: 'relative', width }}>
              <Box sx={{ position: 'relative', height: HEAD, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.subtle' }}>{head}</Box>
              <Box ref={gridRef} sx={{ position: 'relative', height: rows.length * ROW }}>
                {shade}
                {rows.map((_, i) => (
                  <Box key={i} sx={{ position: 'absolute', left: 0, right: 0, top: (i + 1) * ROW - 1, height: '1px', bgcolor: 'divider' }} />
                ))}
                {today >= axis.start && today <= axis.end && (
                  <Box sx={{ position: 'absolute', left: x(today) + dw / 2 - 1, top: 0, width: 2, height: '100%', bgcolor: 'error.main', opacity: 0.7 }} />
                )}
                <svg width={width} height={rows.length * ROW} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
                  <defs>
                    <marker id="wbs-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                      <path d="M0 0L10 5L0 10z" style={{ fill: lineColor }} />
                    </marker>
                    <marker id="wbs-arrow-late" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                      <path d="M0 0L10 5L0 10z" style={{ fill: lateColor }} />
                    </marker>
                  </defs>
                  {linkPaths}
                  {rubber}
                </svg>
                {rows.map(({ item, hasChildren }, i) => {
                  const top = i * ROW;
                  const span = hasChildren ? summarySpan(item.number, items) : null;
                  if (span) {
                    return (
                      <HoverTip title={`#${item.number} ${item.title} · ${dateOf(span.start)} ~ ${dateOf(span.end)}`} key={item.number}>
                        <Box
                          sx={{ position: 'absolute', left: x(span.start), width: x(span.end + 1) - x(span.start), top: top + 15, height: 10, bgcolor: 'text.primary', borderRadius: 0.5, opacity: 0.85 }}
                        />
                      </HoverTip>
                    );
                  }
                  const bar = shownBar(item);
                  const over = drag?.kind === 'link' && drag.over === item.number;
                  if (bar.kind === 'range') {
                    const c = barColors(theme, item.status);
                    const w = x(bar.end + 1) - x(bar.start);
                    const lifted = (drag?.kind === 'bar' && drag.number === item.number) || saving?.number === item.number;
                    return (
                      <HoverTip title={drag ? '' : `#${item.number} ${item.title} · ${dateOf(bar.start)} ~ ${dateOf(bar.end)}`} key={item.number}>
                        <Box
                          data-wbs-bar={item.number}
                          onClick={() => void navigate(issuePath(slug, item.number))}
                          sx={{
                            position: 'absolute',
                            left: x(bar.start),
                            width: w,
                            top: top + 8,
                            height: 24,
                            borderRadius: 1.5,
                            bgcolor: c.bg,
                            color: c.fg,
                            border: c.border ? `1px solid ${c.border}` : undefined,
                            backgroundImage: c.striped ? `repeating-linear-gradient(45deg, transparent 0 6px, ${textTint(theme, 0.15)} 6px 12px)` : undefined,
                            boxShadow: lifted ? 4 : over ? `0 0 0 3px ${tint(theme, 'primary', 0.5)}` : undefined,
                            display: 'flex',
                            alignItems: 'center',
                            cursor: 'pointer',
                            userSelect: 'none',
                          }}
                        >
                          {canEdit && <Box {...barDrag({ number: item.number, mode: 'move', from: { start: bar.start, end: bar.end } })} sx={{ position: 'absolute', inset: '0 8px', cursor: 'grab', touchAction: 'pan-x pan-y' }} />}
                          {w > 46 && (
                            <Typography variant="caption" sx={{ fontFamily: 'monospace', fontWeight: 800, px: 1.25, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
                              #{item.number}
                            </Typography>
                          )}
                          {canEdit && (
                            <>
                              <Box {...barDrag({ number: item.number, mode: 'start', from: { start: bar.start, end: bar.end } })} onClick={stop} sx={handleSx('left')} aria-label={t('plan.wbs.dragStart')} />
                              <Box {...barDrag({ number: item.number, mode: 'end', from: { start: bar.start, end: bar.end } })} onClick={stop} sx={handleSx('right')} aria-label={t('plan.wbs.dragEnd')} />
                              <Box
                                {...linkDrag(item.number)}
                                onClick={stop}
                                aria-label={t('plan.wbs.dragLink', { number: item.number })}
                                sx={{ position: 'absolute', right: -15, top: 6, width: 12, height: 12, borderRadius: '50%', border: 2, borderColor: 'text.secondary', bgcolor: 'background.paper', cursor: 'crosshair', touchAction: 'none' }}
                              />
                            </>
                          )}
                        </Box>
                      </HoverTip>
                    );
                  }
                  if (bar.kind === 'due') {
                    return (
                      <Box key={item.number} data-wbs-bar={item.number} sx={{ position: 'absolute', left: x(bar.day) + dw / 2 - 8, top: top + 12, width: 16, height: 16 }}>
                        <HoverTip title={drag ? '' : `#${item.number} ${item.title} · ${t('plan.wbs.dueOnly', { date: dateOf(bar.day) })}`}>
                          <Box
                            {...(canEdit ? barDrag({ number: item.number, mode: 'due', from: { start: bar.day, end: bar.day } }) : {})}
                            sx={{ width: 16, height: 16, bgcolor: 'warning.main', transform: 'rotate(45deg)', borderRadius: 0.5, cursor: canEdit ? 'grab' : 'default', boxShadow: over ? `0 0 0 3px ${tint(theme, 'primary', 0.5)}` : undefined, touchAction: 'pan-x pan-y' }}
                          />
                        </HoverTip>
                        {canEdit && (
                          <Box
                            {...linkDrag(item.number)}
                            aria-label={t('plan.wbs.dragLink', { number: item.number })}
                            sx={{ position: 'absolute', left: 22, top: 2, width: 12, height: 12, borderRadius: '50%', border: 2, borderColor: 'text.secondary', bgcolor: 'background.paper', cursor: 'crosshair', touchAction: 'none' }}
                          />
                        )}
                      </Box>
                    );
                  }
                  return (
                    <Box
                      key={item.number}
                      {...(canEdit ? barDrag({ number: item.number, mode: 'create', from: null }) : {})}
                      sx={{ position: 'absolute', left: 0, right: 0, top, height: ROW, cursor: canEdit ? 'crosshair' : 'default', touchAction: 'pan-x pan-y' }}
                    >
                      <Typography
                        variant="caption"
                        sx={{ position: 'sticky', left: 8, top: 0, display: 'inline-block', mt: 1.1, ml: 1, px: 1, py: 0.25, border: 1, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 1, color: 'text.secondary', pointerEvents: 'none', whiteSpace: 'nowrap' }}
                      >
                        {canEdit ? t('plan.wbs.noDateDrag') : t('plan.wbs.noDate')}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </Box>
        </Paper>
      )}

      {/* 끄는 동안 손가락 · 마우스 옆에 보이는 것 */}
      {drag && (drag.kind === 'row' || moveLabel) && (
        <FloatingLabel x={drag.kind === 'bar' ? undefined : drag.x} follow={drag.kind !== 'bar'} y={drag.kind === 'bar' ? undefined : drag.y}>
          {drag.kind === 'row'
            ? drag.over === null
              ? `#${drag.number}`
              : drag.over === 'top'
                ? t('plan.wbs.toTopShort', { number: drag.number })
                : rowDropOk(drag.over)
                  ? t('plan.wbs.nestUnder', { number: drag.number, parent: drag.over })
                  : t('plan.wbs.cannotNest', { parent: drag.over })
            : moveLabel}
        </FloatingLabel>
      )}

      <Menu
        open={linkMenu !== null}
        onClose={() => setLinkMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={linkMenu ? { left: linkMenu.x, top: linkMenu.y } : undefined}
      >
        {linkMenu && (
          <Box>
            <Typography variant="caption" sx={{ px: 2, py: 0.5, display: 'block', fontWeight: 700, color: 'text.secondary' }}>
              {t('plan.wbs.linkMenu', { from: linkMenu.from, to: linkMenu.to })}
            </Typography>
            {linked(links, linkMenu.from, linkMenu.to) ? (
              <MenuItem disabled>{t('plan.wbs.alreadyLinked')}</MenuItem>
            ) : (
              (['precedes', 'follows', 'relates'] as const).map((choice) => (
                <MenuItem key={choice} onClick={() => chooseLink(choice)}>
                  <ListItemText primary={t(`plan.wbs.choice.${choice}`)} secondary={t(`plan.wbs.choiceHelp.${choice}`, { from: linkMenu.from, to: linkMenu.to })} />
                </MenuItem>
              ))
            )}
          </Box>
        )}
      </Menu>
      <Menu
        open={unlinkMenu !== null}
        onClose={() => setUnlinkMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={unlinkMenu ? { left: unlinkMenu.x, top: unlinkMenu.y } : undefined}
      >
        {unlinkMenu && (
          <MenuItem
            onClick={() => {
              const { link } = unlinkMenu;
              setUnlinkMenu(null);
              void actions.unlink(link.source, link.id);
            }}
          >
            <ListItemText
              primary={t('plan.wbs.unlink')}
              secondary={t('plan.wbs.linkTitle', { source: unlinkMenu.link.source, target: unlinkMenu.link.target, type: t(`links.type.${unlinkMenu.link.type}`) })}
            />
          </MenuItem>
        )}
      </Menu>
    </Box>
  );
}

/** 손잡이 · 연결 점을 눌러도 막대의 「일감 열기」가 되지 않게 */
function stop(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

function handleSx(side: 'left' | 'right') {
  return {
    position: 'absolute',
    [side]: 0,
    top: 0,
    width: 8,
    height: '100%',
    cursor: 'ew-resize',
    touchAction: 'none',
    '&::after': { content: '""', position: 'absolute', [side]: 2, top: 5, width: 3, height: 14, borderRadius: 1, bgcolor: 'currentColor', opacity: 0.55 },
  } as const;
}

function Legend({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      {icon}
      <Typography variant="caption">{text}</Typography>
    </Stack>
  );
}

/** 끄는 동안의 알림 — 줄 끌기는 손가락 옆을 따라가고, 막대 끌기는 화면 아래 가운데에 */
function FloatingLabel({ x, y, follow, children }: { x?: number; y?: number; follow: boolean; children: ReactNode }) {
  return (
    <Box
      role="status"
      sx={{
        position: 'fixed',
        zIndex: (theme) => theme.zIndex.tooltip,
        pointerEvents: 'none',
        ...(follow && x !== undefined && y !== undefined ? { left: x + 14, top: y + 14 } : { left: '50%', bottom: 24, transform: 'translateX(-50%)' }),
        bgcolor: 'text.primary',
        color: 'background.paper',
        px: 1.25,
        py: 0.5,
        borderRadius: 1.5,
        typography: 'caption',
        fontWeight: 700,
        boxShadow: 3,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </Box>
  );
}
