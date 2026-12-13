import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';

import { issuePath, newIssuePath, projectIssuesPath } from '@/app/routes';
import { useProjectPath } from '@/features/project/ProjectCrumbs';
import { useProject } from '@/features/project/project-context';
import { useProjectsQuery } from '@/features/project/queries';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { issueApi } from '@/shared/api/endpoints';
import { errorMessage, isApiError } from '@/shared/api/http';
import type { IssueType } from '@/shared/api/types';
import { PathTitle } from '@/shared/ui/PathTitle';
import { ForbiddenState, LoadingState } from '@/shared/ui/States';

import {
  buildIssueCreate,
  creatableStatuses,
  dateProblems,
  emptyIssueForm,
  estimateProblem,
  issueErrorField,
  type IssueFormValues,
} from './issue-form';
import { IssueForm, type IssueFormErrors } from './IssueForm';
import { parseIssueNumber, storeIssue, useIssueQuery, useIssueTypesQuery } from './queries';
import { useEditorUpload } from './use-attachment-upload';

/** 처음 고를 유형 — 작업(task)이 있으면 그것, 없으면 첫 유형 */
/** 새 일감의 처음 유형 — 쓰는 유형 가운데 첫째(새기능). 더 쓰지 않는 옛 유형은 고르지 않는다 */
function defaultType(types: IssueType[]): string {
  return types.find((type) => type.active)?.key ?? '';
}

/**
 * 새 일감 — 유형 · 제목 · 설명 · 상태 · 관리자 · 담당자 · 상위 일감 · 날짜를 정해 만든다(moai-wiki 의 새 페이지 자리).
 * ?parent=12 로 들어오면 그 일감 아래에 만든다. 만들 수 있는지는 서버가 준 이 프로젝트의 "할 수 있는 일"(createIssue)로만 가린다.
 * 맨 위에서 프로젝트를 바꿀 수 있다(일감 #1083 — 사용자 「새일감 등록화면에 프로젝트 선택하는 부분이 없는데?」) — 그 프로젝트의 새 일감 화면으로 가며 쓰던 제목 · 설명을 가져간다.
 */
export function NewIssuePage() {
  const { workspace } = useWorkspace();
  const project = useProject();
  const [params] = useSearchParams();
  const parentNumber = parseIssueNumber(params.get('parent') ?? undefined);
  const parent = useIssueQuery(workspace.slug, parentNumber);
  const types = useIssueTypesQuery(workspace.slug, project.key);
  // 다른 프로젝트에서 바꿔 들어왔으면 쓰던 제목 · 설명
  const draft = (useLocation().state as { draft?: Pick<IssueFormValues, 'title' | 'description'> } | null)?.draft;

  if (!project.myActions.includes('createIssue')) {
    return <ForbiddenState />;
  }
  // 상위 일감 이름과 유형 목록을 받은 뒤에 양식을 연다(처음 값을 한 번에 채운다)
  if (types.isPending || (parentNumber !== undefined && parent.isPending)) {
    return <LoadingState />;
  }
  // 상위 일감은 같은 프로젝트여야 한다(서버가 막는다) — 다른 프로젝트의 번호로 들어오면 상위 없이 연다
  const parentRef = parent.data && parent.data.project.key === project.key ? { number: parent.data.number, title: parent.data.title } : null;
  return (
    <NewIssueForm
      // 프로젝트를 바꾸면 양식을 새로 연다(유형 · 사람 · 모듈은 프로젝트마다 다르다)
      key={project.key}
      types={types.data}
      initial={{ ...emptyIssueForm(defaultType(types.data ?? []), parentRef?.number ?? null), ...draft }}
      parent={parentRef}
    />
  );
}

function NewIssueForm({
  types,
  initial,
  parent,
}: {
  types: IssueType[] | undefined;
  initial: IssueFormValues;
  parent: { number: number; title: string } | null;
}) {
  const { t } = useTranslation(['issue', 'common']);
  const { workspace } = useWorkspace();
  const project = useProject();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<IssueFormValues>(initial);
  const [errors, setErrors] = useState<IssueFormErrors>({});
  const [busy, setBusy] = useState(false);
  // 새 일감에는 아직 올릴 곳이 없다 — 편집기 손잡이(방금 친 글 받기)만 쓴다
  const upload = useEditorUpload(null);

  const change = (patch: Partial<IssueFormValues>) => {
    setForm((before) => ({ ...before, ...patch }));
    setErrors((before) => {
      const next = { ...before };
      for (const key of Object.keys(patch) as (keyof IssueFormValues)[]) {
        delete next[key];
      }
      return next;
    });
  };

  const backTo = parent ? issuePath(workspace.slug, parent.number) : projectIssuesPath(workspace.slug, project.key);
  const path = useProjectPath(t('create.title'));
  // 고를 수 있는 프로젝트 — 내가 일감을 만들 수 있는 열린 프로젝트(서버가 준 myActions). 지금 프로젝트는 늘 있다
  const projects = useProjectsQuery(workspace.slug);
  const choices = (projects.data ?? []).filter((p) => p.myActions.includes('createIssue'));
  if (!choices.some((p) => p.key === project.key)) {
    choices.unshift({ ...project });
  }
  const switchProject = (key: string) => {
    if (key === project.key) {
      return;
    }
    // 상위 일감은 같은 프로젝트여야 해서 두고 간다
    const description = upload.flush() ?? form.description;
    void navigate(newIssuePath(workspace.slug, key), { replace: true, state: { draft: { title: form.title, description } } });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // 방금 친 설명은 아직 올라오지 않았을 수 있다 — 바로 받는다
    const description = upload.flush() ?? form.description;
    const found: IssueFormErrors = {};
    if (!form.title.trim()) {
      found.title = t('form.titleRequired');
    }
    for (const { field, problem } of dateProblems(form)) {
      found[field] = t(`form.${problem}`);
    }
    const estimate = estimateProblem(form.estimatedHours);
    if (estimate) {
      found.estimatedHours = t(`form.${estimate}`);
    }
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    setBusy(true);
    try {
      const created = await issueApi.create(workspace.slug, project.key, buildIssueCreate({ ...form, description }));
      storeIssue(queryClient, workspace.slug, created);
      toast.success(t('create.created', { number: created.number }));
      void navigate(issuePath(workspace.slug, created.number), { replace: true });
    } catch (e) {
      const field = isApiError(e) ? (issueErrorField(e.code) ?? (e.code === 'ISSUE_NOT_FOUND' ? 'parent' : undefined)) : undefined;
      if (field && isApiError(e)) {
        setErrors({ [field]: e.message });
      } else {
        toast.error(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box component="form" noValidate onSubmit={(event) => void submit(event)}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{ alignItems: { xs: 'stretch', sm: 'flex-start' }, justifyContent: 'space-between', mb: 2 }}
      >
        <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
          {/* 머리는 다른 화면과 같은 위치 줄 「워크스페이스 › 프로젝트 › 새 일감」 */}
          <PathTitle items={path} heading />
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5, maxWidth: 680 }}>
            {t('create.description')}
          </Typography>
          {parent && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.25 }} noWrap>
              {t('create.parentNote', { number: parent.number, title: parent.title })}
            </Typography>
          )}
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0 }}>
          <Button component={RouterLink} to={backTo} color="inherit">
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" variant="contained" loading={busy}>
            {t('create.submit')}
          </Button>
        </Stack>
      </Stack>
      <IssueForm
        slug={workspace.slug}
        project={project}
        value={form}
        projectSlot={
          <TextField
            select
            label={t('create.project')}
            value={project.key}
            onChange={(event) => switchProject(event.target.value)}
            helperText={t('create.projectHelp')}
            // 칸에는 이름만(목록 줄은 이름 + 주소 이름 두 줄이라 그대로 그리면 칸이 높아진다)
            slotProps={{ select: { renderValue: (key) => choices.find((p) => p.key === key)?.name ?? String(key) } }}
          >
            {choices.map((p) => (
              <MenuItem key={p.key} value={p.key}>
                <ListItemText
                  primary={p.name}
                  secondary={p.key !== p.name ? p.key : undefined}
                  slotProps={{ secondary: { sx: { fontFamily: 'monospace' } } }}
                />
              </MenuItem>
            ))}
          </TextField>
        }
        onChange={change}
        initialLabels={{ manager: null, assignee: null, parent }}
        types={types}
        errors={errors}
        managerHelp={t('form.managerHelp')}
        upload={upload}
        prefillOnMount
        // 보류 · 취소 · 확인요청은 까닭(댓글)과 함께 옮기는 상태라 만든 뒤에 바꾸고(api 도 만들기에서 400 STATUS_REASON_REQUIRED),
        // 확인완료는 관리자가 확인요청을 확인할 때 쓴다(2026-11-25, 일감 #272)
        statusOptions={creatableStatuses}
        statusNote={t('form.statusCreateNote')}
      />
    </Box>
  );
}
