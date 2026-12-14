import ArrowDropDownRounded from '@mui/icons-material/ArrowDropDownRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import InputAdornment from '@mui/material/InputAdornment';
import Popover from '@mui/material/Popover';
import type { PopperProps } from '@mui/material/Popper';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { projectPath } from '@/app/routes';
import { useWorkspace } from '@/features/workspace/workspace-context';
import type { ProjectSummary } from '@/shared/api/types';

import { useProjectsQuery } from './queries';

/** 목록을 창 안에 바로 펼친다(떠 있는 상자 없이) — 고르기 창은 이미 Popover 라 겹치지 않게. MUI 가 붙이는 position: absolute 를 풀어야 창 안에 든다 */
function InlineList({ children, className }: PopperProps) {
  return (
    <div className={className} style={{ position: 'static', width: '100%' }}>
      {typeof children === 'function' ? null : children}
    </div>
  );
}

/**
 * 프로젝트 홈 위치 줄의 프로젝트 이름 — 누르면 다른 프로젝트를 찾아 고른다(이름 · key). 고르면 그 프로젝트 홈의 **지금 탭**(`?view=`)으로 간다 —
 * 일감 목록의 조건(모듈 · 세션 등)은 프로젝트마다 달라 가져가지 않는다(일감 #1097, 사용자: 「여기 프로젝트 컴보박스로 선택할수 있게 해줘 그리고 검색도 가능하게
 * 그래서 선택하면 해당 프로젝트 현재 선택된 탭으로 이동하게 해줘」). 목록은 내가 읽을 수 있는 열린 프로젝트(서버가 거른 것).
 */
export function ProjectSwitcher({ project }: { project: { key: string; name: string } }) {
  const { t } = useTranslation('workspace');
  const { workspace } = useWorkspace();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projects = useProjectsQuery(workspace.slug);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);

  const options: ProjectSummary[] = projects.data ?? [];

  const go = (next: ProjectSummary | null) => {
    close();
    if (!next || next.key === project.key) {
      return;
    }
    const view = params.get('view');
    navigate(projectPath(workspace.slug, next.key) + (view ? `?view=${encodeURIComponent(view)}` : ''));
  };

  return (
    <>
      <ButtonBase
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-label={t('projectSwitch.open', { name: project.name })}
        sx={{
          font: 'inherit',
          color: 'inherit',
          maxWidth: '100%',
          borderRadius: 1,
          // 옆 여백 · 음수 여백을 두지 않는다 — 음수 여백만큼 h1 이 좁아져 이름이 잘린다
          gap: 0.25,
          '&:hover': { color: 'primary.main' },
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 },
        }}
      >
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {project.name}
        </Box>
        <ArrowDropDownRounded sx={{ fontSize: 22, color: 'text.secondary', flexShrink: 0 }} />
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { width: { xs: 'calc(100vw - 32px)', sm: 340 }, mt: 0.5, p: 1 } } }}
      >
        <Autocomplete<ProjectSummary, false, false, false>
          open
          disablePortal
          autoHighlight
          // 고른 값은 두지 않는다 — 입력이 비어 있어 바로 찾는다(지금 프로젝트는 목록의 확인 표시)
          value={null}
          options={options}
          loading={projects.isLoading}
          onChange={(_, next) => go(next)}
          onClose={(_, reason) => reason === 'escape' && close()}
          getOptionLabel={(p) => p.name}
          getOptionKey={(p) => p.key}
          filterOptions={(list, state) => {
            const q = state.inputValue.trim().toLowerCase();
            return !q ? list : list.filter((p) => p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q));
          }}
          noOptionsText={t('projectSwitch.empty')}
          loadingText={t('projectSwitch.loading')}
          slots={{ popper: InlineList }}
          slotProps={{ listbox: { sx: { maxHeight: 360, py: 0.5 } }, paper: { elevation: 0, sx: { mt: 0.5, bgcolor: 'transparent' } } }}
          renderOption={(props, option) => {
            const { key, ...rest } = props;
            const here = option.key === project.key;
            return (
              <Box component="li" key={key} {...rest} sx={{ gap: 1, alignItems: 'center' }}>
                <CheckRounded sx={{ fontSize: 18, color: 'primary.main', visibility: here ? 'visible' : 'hidden', flexShrink: 0 }} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Box sx={{ fontWeight: here ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{option.name}</Box>
                  <Box sx={{ color: 'text.secondary', fontSize: 12, fontFamily: 'monospace' }}>{option.key}</Box>
                </Box>
              </Box>
            );
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              size="small"
              placeholder={t('projectSwitch.search')}
              slotProps={{
                ...params.slotProps,
                input: {
                  ...params.slotProps.input,
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded fontSize="small" />
                    </InputAdornment>
                  ),
                },
                htmlInput: { ...params.slotProps.htmlInput, 'aria-label': t('projectSwitch.search') },
              }}
            />
          )}
        />
      </Popover>
    </>
  );
}
