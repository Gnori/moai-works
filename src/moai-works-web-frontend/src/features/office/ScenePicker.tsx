import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { projectKeys, useProjectsQuery } from '@/features/project/queries';
import { workspaceKeys } from '@/features/workspace/queries';
import { useWorkspace } from '@/features/workspace/workspace-context';
import { projectApi, workspaceApi } from '@/shared/api/endpoints';
import { errorMessage } from '@/shared/api/http';

import { grounds, groundThumb, isGround, isTheme, roomThumb, themes, themesOf } from './office-art';
import { officeKeys } from './queries';

interface SceneOption {
  /** null = 자동 */
  value: string | null;
  label: string;
  hint?: string;
  img?: string;
}

/**
 * 그림 고르기 칸 — 작은 그림이 늘어선 하나 고르기(radiogroup). 고른 것은 테두리 · 확인 표시, 바로 저장한다(일감 #1093).
 * 자동 칸은 지금 자동으로 정해진 그림을 흐리게 보인다.
 */
function SceneOptions({
  label,
  options,
  value,
  busy,
  onPick,
}: {
  label: string;
  options: SceneOption[];
  value: string | null;
  busy: boolean;
  onPick: (value: string | null) => void;
}) {
  return (
    <Box
      role="radiogroup"
      aria-label={label}
      sx={{
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
      }}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <ButtonBase
            key={option.value ?? 'auto'}
            role="radio"
            aria-checked={on}
            disabled={busy}
            onClick={() => !on && onPick(option.value)}
            sx={{
              display: 'block',
              textAlign: 'left',
              borderRadius: 2,
              overflow: 'hidden',
              border: 2,
              borderColor: on ? 'primary.main' : 'divider',
              bgcolor: 'background.paper',
              position: 'relative',
              '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            <Box sx={{ aspectRatio: '3 / 2', bgcolor: 'action.hover', position: 'relative' }}>
              {option.img ? (
                <Box
                  component="img"
                  src={option.img}
                  alt=""
                  loading="lazy"
                  sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: option.value === null ? 0.55 : 1 }}
                />
              ) : null}
              {option.value === null && (
                <AutoAwesomeRounded sx={{ position: 'absolute', inset: 0, m: 'auto', fontSize: 32, color: 'primary.main' }} />
              )}
              {on && (
                <CheckCircleRounded
                  sx={{ position: 'absolute', top: 6, right: 6, color: 'primary.main', bgcolor: 'background.paper', borderRadius: '50%' }}
                />
              )}
            </Box>
            <Box sx={{ px: 1.25, py: 0.75 }}>
              <Typography variant="body2" sx={{ fontWeight: on ? 700 : 500 }} noWrap>
                {option.label}
              </Typography>
              {option.hint && (
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }} noWrap>
                  {option.hint}
                </Typography>
              )}
            </Box>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** 팀 사무실 배경 고르기 창 — 프로젝트 「관리 ▾」에서(project.manage 가 있는 사람에게만 메뉴가 보인다 — 판정은 api) */
export function OfficeThemeDialog({ project, onClose }: { project: { key: string; officeTheme?: string | null }; onClose: () => void }) {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const queryClient = useQueryClient();
  const projects = useProjectsQuery(workspace.slug);
  const [value, setValue] = useState<string | null>(isTheme(project.officeTheme) ? project.officeTheme : null);
  const [busy, setBusy] = useState(false);
  // 자동 칸에 보일 것 — 이 프로젝트의 선택을 뺀 목록으로 나눈 테마(다른 팀이 고른 것은 그대로)
  const autoNow = themesOf((projects.data ?? []).map((p) => (p.key === project.key ? { key: p.key } : p)))(project.key);

  const pick = async (next: string | null) => {
    setBusy(true);
    try {
      const updated = await projectApi.setOfficeTheme(workspace.slug, project.key, next);
      setValue(next);
      queryClient.setQueryData(projectKeys.detail(workspace.slug, project.key), updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.lists(workspace.slug) }),
        queryClient.invalidateQueries({ queryKey: officeKeys.village(workspace.slug) }),
      ]);
      toast.success(t('scene.saved'));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const options: SceneOption[] = [
    { value: null, label: t('scene.auto'), hint: t(`scene.themes.${autoNow}`), img: roomThumb(autoNow) },
    ...themes.map((theme) => ({ value: theme, label: t(`scene.themes.${theme}`), img: roomThumb(theme) })),
  ];
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{t('scene.themeTitle')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
          {t('scene.themeHelp')}
        </Typography>
        <SceneOptions label={t('scene.themeTitle')} options={options} value={value} busy={busy} onPick={(v) => void pick(v)} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          {t('scene.close')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** 빌리지 바탕 고르기 — 워크스페이스 설정 화면의 칸(workspace.settings.manage — 화면이 그 권한으로만 열린다, 판정은 api) */
export function VillageGroundCard() {
  const { t } = useTranslation('office');
  const { workspace } = useWorkspace();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const value = isGround(workspace.villageGround) && workspace.villageGround !== 'meadow' ? workspace.villageGround : 'meadow';

  const pick = async (next: string | null) => {
    setBusy(true);
    try {
      const updated = await workspaceApi.setVillageGround(workspace.slug, next === 'meadow' ? null : next);
      queryClient.setQueryData(workspaceKeys.detail(workspace.slug), updated);
      toast.success(t('scene.saved'));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const options: SceneOption[] = grounds.map((ground) => ({ value: ground, label: t(`scene.grounds.${ground}`), img: groundThumb(ground) }));
  return (
    <Card sx={{ mt: 3 }}>
      <CardHeader title={t('scene.groundTitle')} subheader={t('scene.groundHelp')} />
      <CardContent sx={{ pt: 0 }}>
        <SceneOptions label={t('scene.groundTitle')} options={options} value={value} busy={busy} onPick={(v) => void pick(v)} />
      </CardContent>
    </Card>
  );
}
