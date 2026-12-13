import CloseRounded from '@mui/icons-material/CloseRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import PublicRounded from '@mui/icons-material/PublicRounded';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

import { useCan } from '@/features/auth/access';
import { useMe } from '@/features/auth/session';
import { date } from '@/shared/lib/format';
import { permissionGroups, useLabels } from '@/shared/lib/labels';
import { RoleChips } from '@/shared/ui/RoleChips';
import { VisuallyHidden } from '@/shared/ui/VisuallyHidden';

import { customRoleNames, useRolesQuery } from './queries';
import { useWorkspace } from './workspace-context';

/** 내 권한을 묶음별로 — 서버가 계산한 myPermissions 를 그대로 보인다. */
function MyPermissions() {
  const { t } = useTranslation();
  const labels = useLabels();
  const can = useCan();
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' } }}>
      {permissionGroups.map(({ group, codes }) => {
        const granted = codes.filter((code) => can(code));
        return (
          <Box key={group} sx={{ p: 2, borderRadius: 2, bgcolor: 'background.subtle' }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {labels.permissionGroup(group)}
              <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 0.75 }}>
                {granted.length}/{codes.length}
              </Typography>
            </Typography>
            <Stack spacing={0.5}>
              {codes.map((code) => {
                const ok = can(code);
                return (
                  <Typography
                    key={code}
                    variant="body2"
                    sx={{ color: ok ? 'text.primary' : 'text.disabled', display: 'flex', gap: 0.75, alignItems: 'center' }}
                  >
                    <Box component="span" aria-hidden sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: ok ? 'success.main' : 'divider', flexShrink: 0 }} />
                    {labels.permission(code)}
                    <VisuallyHidden>{ok ? t('a11y.granted') : t('a11y.denied')}</VisuallyHidden>
                  </Typography>
                );
              })}
            </Stack>
          </Box>
        );
      })}
    </Box>
  );
}

/**
 * 회사 정보 · 내 역할과 할 수 있는 일 — 오피스 빌리지의 회사 카드를 누르면 뜨는 창(예전 워크스페이스 홈, 일감 #1073.
 * 사용자 「"내 역할과 할 수 있는 일" 빌리지 탭에서 메뉴 클릭하면 팝업으로 보여줘도될듯」 · 「만든날이야 회사 정보에 잇음 될듯」).
 * 멤버 수 · 대기 중인 가입 신청은 빌리지 위 칩에 있다.
 */
export function WorkspaceInfoDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('workspace');
  const { t: tc } = useTranslation();
  const { workspace } = useWorkspace();
  const labels = useLabels();
  const me = useMe();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));
  const roles = useRolesQuery(workspace.slug);
  const personal = workspace.kind === 'PERSONAL';
  const isPublic = workspace.visibility === 'PUBLIC';
  const description = workspace.description ?? (personal ? t('home.personalDescription', { name: me.displayName }) : undefined);

  return (
    <Dialog open onClose={onClose} fullScreen={narrow} fullWidth maxWidth="md" aria-labelledby="workspace-info-title">
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pr: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {personal ? t('home.personalEyebrow') : t('home.teamEyebrow')}
          </Typography>
          <Typography id="workspace-info-title" component="h2" variant="h6" sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}>
            {workspace.name}
          </Typography>
          {description && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
              {description}
            </Typography>
          )}
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1.25 }}>
            <Chip
              size="small"
              icon={isPublic ? <PublicRounded /> : <LockRounded />}
              label={isPublic ? t('home.public') : t('home.private')}
              variant="outlined"
            />
            {isPublic && <Chip size="small" label={labels.joinPolicyShort(workspace.joinPolicy)} variant="outlined" />}
            <Chip size="small" label={t('home.address', { slug: workspace.slug })} variant="outlined" sx={{ fontFamily: 'monospace' }} />
            <Chip size="small" icon={<CheckCircleRounded />} label={`${t('home.createdAt')} ${date(workspace.createdAt)}`} variant="outlined" />
          </Stack>
        </Box>
        <IconButton aria-label={tc('actions.close')} onClick={onClose} size="small">
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('home.myRolesTitle')}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
          {t('home.myRolesSubtitle')}
        </Typography>
        <Stack spacing={2.5}>
          <RoleChips roles={workspace.myRoles} customNames={customRoleNames(roles.data)} />
          <MyPermissions />
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
