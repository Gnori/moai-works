import AddRounded from '@mui/icons-material/AddRounded';
import VpnKeyRounded from '@mui/icons-material/VpnKeyRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Typography from '@mui/material/Typography';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isSystemAdmin } from '@/features/auth/guards';
import { useMe } from '@/features/auth/session';
import type { McpKey, McpKeyStatusFilter } from '@/shared/api/types';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/States';

import { KeyAccessLogDialog } from '@/features/mcp-access/KeyAccessLogDialog';

import { ExpireKeyDialog } from './ExpireKeyDialog';
import { IssueKeyDialog } from './IssueKeyDialog';
import { SettingsSectionHeader } from '@/features/me/SettingsSectionHeader';

import { issuableWorkspaces } from './mcp-key';
import { KeyStatusFilter, McpKeyList } from './McpKeyList';
import { useMyMcpKeysQuery } from './queries';

/** 내 키 목록의 기본 상태 — 지금 쓰는 키부터 보인다. 만료된 키는 전체 · 만료에서 */
const DEFAULT_STATUS: McpKeyStatusFilter = 'ACTIVE';

/**
 * 개인 설정 › 내 MCP 키 — 내 키, 발급(원문은 한 번만, 워크스페이스를 고르지 않는다), 만료시키기(이유를 적을 수 있다),
 * 키마다 호출 수와 접근 기록(그 키로 들어온 요청 전부 — 대화상자, FR-MCP-010).
 * 키 하나로 내가 속한 워크스페이스 모두에서(역할에 MCP 권한이 있는 곳) 일한다(ADR-029). 키는 주인만 만료시킨다.
 * 개인 설정 대화상자 안의 칸이다(?settings=mcp-keys) — 발급 · 만료 대화상자는 그 위에 겹쳐 열린다.
 * 키는 지우지 않는다. 시스템 관리자 계정도 이 칸에서 자기 키를 받는다(2026-11-29 ADR-031) — 워크스페이스가 없어도 받고, 그 키는 시스템 관리
 * 입구(/mcp/system)에서만 일한다(판정은 api). 그래서 시스템 관리자에게는 워크스페이스 안내 대신 시스템 관리 입구 안내를 보인다.
 * 상태 조건은 이 칸 안에서만 쓰므로 주소에 남기지 않는다(주소의 settings 는 대화상자의 몫).
 */
export function MyMcpKeysSection() {
  const { t } = useTranslation(['mcp', 'common']);
  const me = useMe();
  const [status, setStatus] = useState<McpKeyStatusFilter>(DEFAULT_STATUS);
  const keys = useMyMcpKeysQuery(status);
  const [issuing, setIssuing] = useState(false);
  const [expiring, setExpiring] = useState<McpKey | null>(null);
  const [watching, setWatching] = useState<McpKey | null>(null);
  const workspaces = useMemo(() => issuableWorkspaces(me.workspaces), [me.workspaces]);
  const systemAdmin = isSystemAdmin(me);
  // 받을 수 있을지는 api 가 판정한다 — 화면은 워크스페이스가 하나도 없는 보통 계정에서만 단추를 끈다
  const canIssue = systemAdmin || workspaces.length > 0;

  const issueButton = (
    <Button variant="contained" startIcon={<AddRounded />} onClick={() => setIssuing(true)} disabled={!canIssue}>
      {t('issue.open')}
    </Button>
  );

  return (
    <>
      <SettingsSectionHeader
        title={t('mine.title')}
        description={t(systemAdmin ? 'mine.descriptionSystem' : 'mine.description')}
        actions={issueButton}
      />
      {!canIssue && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('issue.noWorkspace')}
        </Alert>
      )}
      <Card>
        <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider', overflowX: 'auto' }}>
          <KeyStatusFilter value={status} onChange={setStatus} />
        </Box>
        {keys.isPending ? (
          <LoadingState />
        ) : keys.isError ? (
          <ErrorState error={keys.error} onRetry={() => keys.refetch()} />
        ) : keys.data.length === 0 ? (
          <EmptyState
            icon={<VpnKeyRounded />}
            title={t(`mine.empty.${status}`)}
            description={t(systemAdmin && status !== 'EXPIRED' ? 'mine.emptyBodySystem' : `mine.emptyBody.${status}`)}
            action={status !== 'EXPIRED' && canIssue ? issueButton : undefined}
          />
        ) : (
          <Box sx={{ opacity: keys.isPlaceholderData ? 0.6 : 1 }}>
            <McpKeyList keys={keys.data} wideColumns={3} canExpire={(k) => k.mine} onExpire={setExpiring} onAccessLog={setWatching} />
          </Box>
        )}
      </Card>
      {keys.data && keys.data.length > 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.5 }}>
          {t('mine.summary', { count: keys.data.length })}
        </Typography>
      )}
      {issuing && <IssueKeyDialog onClose={() => setIssuing(false)} />}
      {expiring && <ExpireKeyDialog target={expiring} onClose={() => setExpiring(null)} />}
      {watching && <KeyAccessLogDialog target={watching} onClose={() => setWatching(null)} />}
    </>
  );
}
