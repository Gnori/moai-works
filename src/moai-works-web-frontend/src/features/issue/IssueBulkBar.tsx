import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { issueApi } from '@/shared/api/endpoints';
import { errorMessage, isApiError } from '@/shared/api/http';
import { issueStatuses, type IssueBulkProblem, type IssueStatus, type IssueSummary } from '@/shared/api/types';
import { useLabels } from '@/shared/lib/labels';

import { needsStatusReason } from './issue-form';
import { IssueStatusChip } from './IssueStatusChip';
import { useIssueTypeName } from './issue-labels';
import { refreshIssues, useIssueTypesQuery } from './queries';

/** 한 번에 고칠 수 있는 일감 수 — api IssueBulkService.MAX_ISSUES 와 같다(넘으면 서버가 TOO_MANY_ISSUES) */
export const BULK_MAX = 100;

type Mode = 'status' | 'type';

/**
 * 골라 바꾸기 막대 — 목록에서 고른 일감의 상태나 유형을 한 번에 바꾼다(2026-11-29, 일감 #420 — 사용자: "이슈 상태변경 여러개를 한번에 할수
 * 있게 해줘" · "유형 변경도"). 고른 것이 있을 때만 목록 위에 보인다. 판정은 api 가 건마다 한다 — 화면은 까닭이 필요한지만 미리 알린다.
 */
export function IssueBulkBar({ slug, projectKey, selected, onClear, onDone }: {
  slug: string;
  /** 프로젝트 목록이면 그 key — 유형 후보를 그 프로젝트에서, 워크스페이스 목록이면 null */
  projectKey: string | null;
  selected: IssueSummary[];
  onClear: () => void;
  /** 바꾼 뒤 — 바꾼 수를 알린다 */
  onDone: (count: number) => void;
}) {
  const { t } = useTranslation('issue');
  const [mode, setMode] = useState<Mode | null>(null);
  return (
    <>
      <Stack
        role="region"
        aria-label={t('bulk.region')}
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ alignItems: 'center', flexWrap: 'wrap', px: 2, py: 1, borderBottom: 1, borderColor: 'divider', bgcolor: 'action.selected' }}
      >
        <Typography variant="body2" role="status" sx={{ fontWeight: 600, mr: 'auto', fontVariantNumeric: 'tabular-nums' }}>
          {t('bulk.selected', { count: selected.length })}
        </Typography>
        <Button size="small" variant="contained" onClick={() => setMode('status')}>
          {t('bulk.changeStatus')}
        </Button>
        <Button size="small" variant="outlined" onClick={() => setMode('type')}>
          {t('bulk.changeType')}
        </Button>
        <Button size="small" color="inherit" onClick={onClear}>
          {t('bulk.clear')}
        </Button>
      </Stack>
      {mode && (
        <BulkDialog
          slug={slug}
          projectKey={projectKey}
          mode={mode}
          selected={selected}
          onClose={() => setMode(null)}
          onDone={(count) => {
            setMode(null);
            onDone(count);
          }}
        />
      )}
    </>
  );
}

function BulkDialog({ slug, projectKey, mode, selected, onClose, onDone }: {
  slug: string;
  projectKey: string | null;
  mode: Mode;
  selected: IssueSummary[];
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const { t } = useTranslation('issue');
  const labels = useLabels();
  const typeName = useIssueTypeName();
  const queryClient = useQueryClient();
  const types = useIssueTypesQuery(slug, projectKey);
  const [status, setStatus] = useState<IssueStatus | ''>('');
  const [type, setType] = useState('');
  const [notes, setNotes] = useState('');
  const [missing, setMissing] = useState<'target' | 'notes' | null>(null);
  const [problems, setProblems] = useState<IssueBulkProblem[]>([]);
  const titleId = `bulk-${mode}`;
  // 까닭 — 고른 일감 가운데 하나라도 그 상태로 옮길 때 까닭이 필요하면(보류 · 취소 · 확인요청 · 확인요청 되돌리기). api 도 건마다 막는다
  const reasonRequired = mode === 'status' && status !== '' && selected.some((item) => needsStatusReason(item.status, status));
  const tooMany = selected.length > BULK_MAX;

  const save = useMutation({
    mutationFn: () =>
      issueApi.bulkUpdate(slug, {
        issues: selected.map((item) => ({ number: item.number, rowVersion: item.rowVersion })),
        ...(mode === 'status' ? { status: status as IssueStatus } : { type }),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: (result) => {
      void refreshIssues(queryClient, slug);
      onDone(result.updated.filter((u) => u.changed).length);
    },
    onError: (e) => {
      const list = isApiError(e, 'BULK_UPDATE_REJECTED') ? (e.details.problems as IssueBulkProblem[] | undefined) : undefined;
      setProblems(list ?? []);
      // 판이 지난 일감이 있으면 목록을 다시 읽는다 — 다시 고르면 새 판으로 보낸다
      if (list?.some((p) => p.code === 'CONCURRENT_UPDATE')) {
        void refreshIssues(queryClient, slug);
      }
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if ((mode === 'status' && status === '') || (mode === 'type' && type === '')) {
      setMissing('target');
      return;
    }
    if (reasonRequired && !notes.trim()) {
      setMissing('notes');
      return;
    }
    setProblems([]);
    save.mutate();
  };

  const problemOf = new Map(problems.filter((p) => p.number !== null).map((p) => [p.number as number, p]));
  const otherError = save.isError && problems.length === 0 ? errorMessage(save.error) : null;

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth aria-labelledby={titleId}>
      <form noValidate onSubmit={submit} style={{ display: 'contents' }}>
        <DialogTitle id={titleId} sx={{ fontWeight: 700 }}>
          {t(mode === 'status' ? 'bulk.statusTitle' : 'bulk.typeTitle', { count: selected.length })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('bulk.body')}
            </Typography>
            {tooMany && <Alert severity="warning">{t('bulk.tooMany', { max: BULK_MAX })}</Alert>}
            {mode === 'status' ? (
              <TextField
                select
                label={t('bulk.statusLabel')}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as IssueStatus);
                  setMissing(null);
                }}
                required
                error={missing === 'target'}
                helperText={missing === 'target' ? t('bulk.targetRequired') : undefined}
              >
                {issueStatuses.map((s) => (
                  <MenuItem key={s} value={s}>
                    {labels.issueStatus(s)}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <TextField
                select
                label={t('bulk.typeLabel')}
                value={type}
                onChange={(event) => {
                  setType(event.target.value);
                  setMissing(null);
                }}
                required
                error={missing === 'target'}
                helperText={missing === 'target' ? t('bulk.targetRequired') : undefined}
              >
                {(types.data ?? []).filter((it) => it.active).map((it) => (
                  <MenuItem key={it.key} value={it.key}>
                    {it.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label={reasonRequired ? t('bulk.notesRequired') : t('bulk.notes')}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setMissing(null);
              }}
              required={reasonRequired}
              multiline
              minRows={2}
              error={missing === 'notes'}
              helperText={missing === 'notes' ? t('bulk.notesMissing') : reasonRequired ? t('bulk.notesReasonHelp') : t('bulk.notesHelp')}
              slotProps={{ htmlInput: { maxLength: 30000 } }}
            />
            {problems.length > 0 && (
              <Alert severity="error" role="alert">
                {t('bulk.rejected', { count: problems.length, total: selected.length })}
              </Alert>
            )}
            {otherError && (
              <Alert severity="error" role="alert">
                {otherError}
              </Alert>
            )}
            {/* 고른 일감 — 막힌 건은 그 줄에 까닭 */}
            <Box
              component="ul"
              aria-label={t('bulk.listLabel')}
              sx={{ m: 0, p: 0, listStyle: 'none', maxHeight: 240, overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}
            >
              {selected.map((item, index) => {
                const problem = problemOf.get(item.number);
                return (
                  <Box
                    component="li"
                    key={item.number}
                    sx={{ px: 1.5, py: 0.75, borderTop: index === 0 ? 0 : 1, borderColor: 'divider', bgcolor: problem ? 'action.hover' : undefined }}
                  >
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>
                        #{item.number}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere', flex: '1 1 160px' }}>
                        {item.title}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {typeName(item.type)}
                      </Typography>
                      <IssueStatusChip status={item.status} />
                    </Stack>
                    {problem && (
                      <Typography variant="caption" sx={{ display: 'block', color: 'error.main', overflowWrap: 'anywhere' }}>
                        {problem.message}
                      </Typography>
                    )}
                  </Box>
                );
              })}
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="inherit" onClick={onClose} disabled={save.isPending}>
            {t('bulk.close')}
          </Button>
          <Button type="submit" variant="contained" loading={save.isPending} disabled={tooMany}>
            {t('bulk.apply', { count: selected.length })}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
