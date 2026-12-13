import CloseRounded from '@mui/icons-material/CloseRounded';
import FullscreenExitRounded from '@mui/icons-material/FullscreenExitRounded';
import FullscreenRounded from '@mui/icons-material/FullscreenRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { issuePath, projectIssuesPath, workspaceIssuesPath } from '@/app/routes';
import { writeIssueFilters, readIssueFilters } from '@/features/issue/issue-filters';
import { IssuePriorityChip } from '@/features/issue/IssuePriorityChip';
import { IssueStatusChip } from '@/features/issue/IssueStatusChip';
import { MarkdownView } from '@/features/issue/MarkdownView';
import { useIssueListQuery, useIssueQuery } from '@/features/issue/queries';
import { openIssueStatuses, type IssueListParams } from '@/shared/api/types';
import { date } from '@/shared/lib/format';
import { HoverTip } from '@/shared/ui/HoverTip';

import { glass } from './scene';

/**
 * 회사 빌리지 · 팀 사무실의 팝업 (2026-12-13 일감 #1058 — 사용자: 「사무실 페이지에서 클릭하면 다른 페이지로 넘어가지 말고 팝업 페이지로 보여주고
 * 전체 화면 전환기능도 넣어」). 장면 안에서 누른 일감 · 일감 목록은 이 자리에서 창으로 열고, 일감 화면 · 목록 화면으로 가는 것은 창 안의 단추로만.
 * 창은 쌓인다 — 목록에서 일감을 열고 닫으면 목록으로 돌아온다.
 */

/** 일감 목록 창의 조건 — 프로젝트 하나(key) 또는 워크스페이스 전체(null) */
export interface ListPopup {
  title: string;
  project: string | null;
  params: IssueListParams;
}

type Popup = { kind: 'issue'; number: number } | ({ kind: 'list' } & ListPopup);

interface Popups {
  openIssue: (number: number) => void;
  openList: (list: ListPopup) => void;
}

const PopupContext = createContext<Popups>({ openIssue: () => undefined, openList: () => undefined });

export function useOfficePopups(): Popups {
  return useContext(PopupContext);
}

/** 열린 일감만 — 목록 창의 기본 조건 */
export function openOnly(params: IssueListParams = {}): IssueListParams {
  return { status: [...openIssueStatuses], ...params };
}

export function OfficePopupProvider({ slug, children }: { slug: string; children: ReactNode }) {
  const [stack, setStack] = useState<Popup[]>([]);
  const openIssue = useCallback((number: number) => setStack((s) => [...s, { kind: 'issue', number }]), []);
  const openList = useCallback((list: ListPopup) => setStack((s) => [...s, { kind: 'list', ...list }]), []);
  const value = useMemo(() => ({ openIssue, openList }), [openIssue, openList]);
  const top = stack[stack.length - 1];
  const close = () => setStack((s) => s.slice(0, -1));
  return (
    <PopupContext.Provider value={value}>
      {children}
      {top?.kind === 'issue' && <IssuePopup key={`i${stack.length}`} slug={slug} number={top.number} onClose={close} />}
      {top?.kind === 'list' && <ListPopupDialog key={`l${stack.length}`} slug={slug} list={top} onClose={close} onOpenIssue={openIssue} />}
    </PopupContext.Provider>
  );
}

function PopupFrame({ title, onClose, actions, children }: { title: ReactNode; onClose: () => void; actions?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation('office');
  const narrow = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  return (
    <Dialog open onClose={onClose} fullScreen={narrow} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: narrow ? 0 : '18px' } } }}>
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pr: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>{title}</Box>
        {actions}
        <IconButton aria-label={t('close')} onClick={onClose} size="small">
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>{children}</DialogContent>
    </Dialog>
  );
}

function IssuePopup({ slug, number, onClose }: { slug: string; number: number; onClose: () => void }) {
  const { t } = useTranslation(['office', 'issue']);
  const query = useIssueQuery(slug, number);
  const issue = query.data;
  const person = (p: { displayName: string | null; username: string | null } | null) => (p ? (p.displayName ?? p.username ?? '') : '—');
  return (
    <PopupFrame
      onClose={onClose}
      title={
        <>
          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
              #{number}
              {issue && ` · ${issue.project.key}`}
            </Typography>
            {issue && <IssueStatusChip status={issue.status} />}
            {issue && <IssuePriorityChip priority={issue.priority} />}
          </Stack>
          <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800 }}>
            {issue?.title ?? <Skeleton width={240} />}
          </Typography>
        </>
      }
      actions={
        <HoverTip title={t('office:popup.openIssuePage')}>
          <IconButton component={RouterLink} to={issuePath(slug, number)} size="small" aria-label={t('office:popup.openIssuePage')}>
            <OpenInNewRounded fontSize="small" />
          </IconButton>
        </HoverTip>
      }
    >
      {query.isError && <Alert severity="error">{t('office:popup.loadFailed')}</Alert>}
      {query.isPending && <Skeleton variant="rounded" height={160} />}
      {issue && (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' },
              gap: 1.5,
              mb: 2,
              p: 1.5,
              borderRadius: 3,
              bgcolor: 'background.subtle',
            }}
          >
            <Field label={t('office:popup.manager')} value={person(issue.manager)} />
            <Field label={t('office:popup.assignee')} value={person(issue.assignee)} />
            <Field label={t('office:popup.agent')} value={issue.agentSession ?? '—'} />
            <Field label={t('office:popup.due')} value={issue.dueDate ? date(issue.dueDate) : '—'} danger={issue.overdue} />
            <Field label={t('office:popup.start')} value={issue.startDate ? date(issue.startDate) : '—'} />
            <Field label={t('office:popup.planned')} value={issue.plannedEndDate ? date(issue.plannedEndDate) : '—'} />
            <Field label={t('office:popup.spent')} value={`${issue.spentHours}h${issue.estimatedHours ? ` / ${issue.estimatedHours}h` : ''}`} />
            <Field label={t('office:popup.modules')} value={issue.modules.map((m) => m.key).join(' · ') || '—'} />
          </Box>
          {issue.description ? (
            <MarkdownView content={issue.description} />
          ) : (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('office:popup.noDescription')}
            </Typography>
          )}
          <Button component={RouterLink} to={issuePath(slug, number)} variant="outlined" size="small" endIcon={<OpenInNewRounded />} sx={{ mt: 2 }}>
            {t('office:popup.openIssuePage')}
          </Button>
        </>
      )}
    </PopupFrame>
  );
}

function Field({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography
        variant="body2"
        sx={{ fontWeight: 600, color: danger ? 'error.main' : 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {value}
      </Typography>
    </Box>
  );
}

const PAGE_SIZE = 20;

function ListPopupDialog({
  slug,
  list,
  onClose,
  onOpenIssue,
}: {
  slug: string;
  list: ListPopup;
  onClose: () => void;
  onOpenIssue: (n: number) => void;
}) {
  const { t } = useTranslation('office');
  const [page, setPage] = useState(0);
  const query = useIssueListQuery(slug, list.project, { ...list.params, page, size: PAGE_SIZE });
  const data = query.data;
  // 같은 조건을 목록 화면의 주소로 — 창 안의 단추로만 간다
  const search = writeIssueFilters({ ...readIssueFilters(new URLSearchParams()), ...toFilters(list.params) }).toString();
  const listPage = list.project ? projectIssuesPath(slug, list.project, search) : workspaceIssuesPath(slug, search);
  return (
    <PopupFrame
      onClose={onClose}
      title={
        <>
          <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800 }}>
            {list.title}
          </Typography>
          {data && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {t('popup.total', { count: data.total })}
            </Typography>
          )}
        </>
      }
      actions={
        <HoverTip title={t('popup.openListPage')}>
          <IconButton component={RouterLink} to={listPage} size="small" aria-label={t('popup.openListPage')}>
            <OpenInNewRounded fontSize="small" />
          </IconButton>
        </HoverTip>
      }
    >
      {query.isError && <Alert severity="error">{t('popup.loadFailed')}</Alert>}
      {query.isPending && <Skeleton variant="rounded" height={200} />}
      {data && data.items.length === 0 && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {t('popup.empty')}
        </Typography>
      )}
      {data?.items.map((i) => (
        <ButtonBase
          key={i.number}
          onClick={() => onOpenIssue(i.number)}
          sx={{
            display: 'flex',
            width: '100%',
            justifyContent: 'flex-start',
            textAlign: 'left',
            gap: 1,
            py: 1,
            px: 0.5,
            borderBottom: 1,
            borderColor: 'divider',
            fontSize: 13.5,
            '&:hover': { bgcolor: 'action.hover' },
          }}
        >
          <IssueStatusChip status={i.status} />
          <Box component="span" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
            #{i.number}
          </Box>
          <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {i.title}
          </Box>
          {i.agentSession && (
            <Chip size="small" variant="outlined" label={i.agentSession} sx={{ display: { xs: 'none', sm: 'inline-flex' }, maxWidth: 180 }} />
          )}
          {i.overdue && (
            <Box component="span" sx={{ color: 'error.main', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {t('agent.overdue')}
            </Box>
          )}
        </ButtonBase>
      ))}
      {data && data.totalPages > 1 && (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'center', alignItems: 'center', mt: 1.5 }}>
          <Button size="small" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            {t('popup.prev')}
          </Button>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {page + 1} / {data.totalPages}
          </Typography>
          <Button size="small" disabled={page + 1 >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            {t('popup.next')}
          </Button>
        </Stack>
      )}
    </PopupFrame>
  );
}

/** 목록 창 조건 → 목록 화면 주소의 조건 */
function toFilters(p: IssueListParams) {
  return {
    status: p.status ?? [],
    module: p.module ?? [],
    ...(p.agentSession ? { agentSession: p.agentSession } : {}),
    ...(p.manager ? { manager: p.manager } : {}),
    ...(p.sort ? { sort: p.sort } : {}),
  };
}

/**
 * 전체 화면 — 장면을 창 전체로 띄운다(브라우저 전체 화면을 쓸 수 있으면 함께). Esc · 브라우저가 전체 화면을 끝내면 같이 끝난다.
 * 장면을 겹(fixed)으로 띄우는 것이라 패널 · 팝업 창은 그 위에 그대로 열린다.
 */
export function useSceneFullscreen(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) {
      return undefined;
    }
    const onChange = () => {
      if (!document.fullscreenElement) {
        setOn(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) {
        setOn(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [on]);
  const toggle = useCallback(() => {
    setOn((was) => {
      const next = !was;
      if (next) {
        document.documentElement.requestFullscreen?.().catch(() => undefined);
      } else if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
      return next;
    });
  }, []);
  return [on, toggle];
}

export function FullscreenButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { t } = useTranslation('office');
  const label = on ? t('fullscreen.exit') : t('fullscreen.enter');
  return (
    <HoverTip title={label}>
      <IconButton
        aria-label={label}
        aria-pressed={on}
        onClick={onToggle}
        sx={(theme) => ({ ...glass(theme), width: { xs: 34, sm: 40 }, height: { xs: 34, sm: 40 } })}
      >
        {on ? <FullscreenExitRounded fontSize="small" /> : <FullscreenRounded fontSize="small" />}
      </IconButton>
    </HoverTip>
  );
}
