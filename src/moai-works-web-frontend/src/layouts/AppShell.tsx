import AdminPanelSettingsRounded from '@mui/icons-material/AdminPanelSettingsRounded';
import AssignmentRounded from '@mui/icons-material/AssignmentRounded';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import KeyboardDoubleArrowLeftRounded from '@mui/icons-material/KeyboardDoubleArrowLeftRounded';
import KeyboardDoubleArrowRightRounded from '@mui/icons-material/KeyboardDoubleArrowRightRounded';
import MenuRounded from '@mui/icons-material/MenuRounded';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { Suspense, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, NavLink, Outlet, useLocation, useMatch } from 'react-router';

import {
  platformRoutes,
  projectPath,
  villagePath,
  routeAllowed,
  workspacePath,
  workspaceRoutes,
  type NavMeta,
} from '@/app/routes';
import { isSystemAdmin } from '@/features/auth/guards';
import { useMe } from '@/features/auth/session';
import { PersonalSettingsDialog } from '@/features/me/PersonalSettingsDialog';
import { NotificationBell, NotificationNavItem } from '@/features/notifications/NotificationBell';
import { parseIssueNumber, useIssueQuery } from '@/features/issue/queries';
import { useProjectsQuery } from '@/features/project/queries';
import { useWorkspaceQuery } from '@/features/workspace/workspace-context';
import { readSetting, storageKeys, writeSetting } from '@/shared/lib/storage';
import { Brand, BrandMark } from '@/shared/ui/Brand';
import { LoadingState } from '@/shared/ui/States';
import { layout } from '@/theme/tokens';
import { HoverTip } from '@/shared/ui/HoverTip';

import { AccountMenu } from './AccountMenu';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NavItem {
  to: string;
  meta: NavMeta;
}

/** 메뉴 묶음의 머리 — 접은 사이드바에서는 이름 대신 가는 줄로 묶음을 나눈다 */
function SectionHeader({ title, compact }: { title: string; compact: boolean }) {
  if (compact) {
    return <Divider sx={{ mx: 1.5, my: 1 }} />;
  }
  return (
    <ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '28px', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em' }}>
      {title}
    </ListSubheader>
  );
}

const navItemSx = (compact: boolean) => ({
  borderRadius: 2,
  mb: 0.25,
  color: 'text.secondary',
  justifyContent: compact ? 'center' : undefined,
  px: compact ? 1 : undefined,
  '&.active': { bgcolor: 'action.selected', color: 'primary.main', '& .MuiListItemIcon-root': { color: 'primary.main' } },
});

/** 접은 사이드바의 항목 — 아이콘만 보이고 이름은 도구 설명 · aria-label 로 */
function CompactTip({ compact, title, children }: { compact: boolean; title: string; children: ReactElement }) {
  return compact ? (
    <Tooltip title={title} placement="right">
      {children}
    </Tooltip>
  ) : (
    children
  );
}

/** 메뉴 한 줄 — 지금 주소면 강조(NavLink). 묶음 아래 하위 메뉴면 들여 쓴다 */
function NavRow({ item, onNavigate, compact, nested = false }: { item: NavItem; onNavigate?: () => void; compact: boolean; nested?: boolean }) {
  const { t } = useTranslation();
  const label = t(`nav.${item.meta.label}`);
  return (
    <CompactTip compact={compact} title={label}>
      <ListItemButton
        component={NavLink}
        to={item.to}
        end={item.meta.end}
        onClick={onNavigate}
        aria-label={compact ? label : undefined}
        sx={[navItemSx(compact), nested && !compact && { pl: 3.5 }]}
      >
        <ListItemIcon sx={{ minWidth: compact ? 0 : 34, color: 'inherit' }}>{item.meta.icon}</ListItemIcon>
        {!compact && <ListItemText primary={label} slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 14 } } }} />}
      </ListItemButton>
    </CompactTip>
  );
}

/** 묶음의 하위 메뉴 가운데 지금 주소인 것이 있는가 — 묶음을 펼친 채로 열고 강조한다 */
function inGroup(pathname: string, items: NavItem[]): boolean {
  return items.some((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
}

/**
 * 메뉴 묶음 — 「관리」(일감 #1074, 사용자: 「멤버, 가입신청, 역할과 권한, 설정, MCP 키, 감사 기록, 접근 기록은 관리 메뉴 만들고 그 하위 메뉴로 넣자」).
 * 펼친 사이드바는 접고 펴는 목록, 아이콘만 남긴 사이드바는 누르면 옆에 하위 메뉴가 뜬다. 지금 화면이 그 아래면 펼친 채로 열린다.
 */
function NavGroup({ label, icon, items, onNavigate, compact }: { label: string; icon: ReactElement; items: NavItem[]; onNavigate?: () => void; compact: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = inGroup(pathname, items);
  // 고른 적이 없으면 지금 화면이 그 아래일 때 펼친다
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const expanded = chosen ?? active;
  const id = 'nav-group-manage';

  if (compact) {
    return (
      <>
        <CompactTip compact title={label}>
          <ListItemButton
            onClick={(e) => setAnchor(e.currentTarget)}
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={anchor ? true : undefined}
            aria-controls={anchor ? id : undefined}
            className={active ? 'active' : undefined}
            sx={navItemSx(true)}
          >
            <ListItemIcon sx={{ minWidth: 0, color: 'inherit' }}>{icon}</ListItemIcon>
          </ListItemButton>
        </CompactTip>
        <Menu
          id={id}
          anchorEl={anchor}
          open={Boolean(anchor)}
          onClose={() => setAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        >
          <ListSubheader sx={{ lineHeight: '32px', fontSize: 12, fontWeight: 700 }}>{label}</ListSubheader>
          {items.map((item) => (
            <MenuItem
              key={item.to}
              component={NavLink}
              to={item.to}
              selected={inGroup(pathname, [item])}
              onClick={() => {
                setAnchor(null);
                onNavigate?.();
              }}
            >
              <ListItemIcon>{item.meta.icon}</ListItemIcon>
              {t(`nav.${item.meta.label}`)}
            </MenuItem>
          ))}
        </Menu>
      </>
    );
  }
  return (
    <>
      <ListItemButton onClick={() => setChosen(!expanded)} aria-expanded={expanded} aria-controls={id} sx={navItemSx(false)}>
        <ListItemIcon sx={{ minWidth: 34, color: active ? 'primary.main' : 'inherit' }}>{icon}</ListItemIcon>
        <ListItemText
          primary={label}
          slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 14, color: active ? 'primary.main' : undefined } } }}
        />
        {expanded ? <ExpandLessRounded fontSize="small" /> : <ExpandMoreRounded fontSize="small" />}
      </ListItemButton>
      <Collapse in={expanded} timeout="auto" unmountOnExit>
        <List id={id} dense disablePadding>
          {items.map((item) => (
            <NavRow key={item.to} item={item} onNavigate={onNavigate} compact={false} nested />
          ))}
        </List>
      </Collapse>
    </>
  );
}

function NavSection({ title, items, onNavigate, compact = false }: { title: string; items: NavItem[]; onNavigate?: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return null;
  }
  const plain = items.filter((item) => !item.meta.group);
  const manage = items.filter((item) => item.meta.group === 'manage');
  return (
    <List dense subheader={<SectionHeader title={title} compact={compact} />} sx={{ px: 1 }}>
      {plain.map((item) => (
        <NavRow key={item.to} item={item} onNavigate={onNavigate} compact={compact} />
      ))}
      {manage.length > 0 && (
        <NavGroup label={t('nav.manage')} icon={<AdminPanelSettingsRounded fontSize="small" />} items={manage} onNavigate={onNavigate} compact={compact} />
      )}
    </List>
  );
}

/** 사이드바에 바로 보이는 프로젝트 수 — 더 있으면 "프로젝트 모두 보기"로 간다 */
const SIDEBAR_PROJECTS = 8;

/**
 * 이 워크스페이스에서 내가 읽을 수 있는 프로젝트로 바로 가는 목록. 프로젝트가 없으면 그리지 않는다 (moai-wiki 의 위키 목록 자리).
 * 일감 하나를 볼 때(정본 주소 /w/:slug/issues/:number — 주소에 프로젝트가 없다)는 그 일감의 지금 프로젝트를 강조한다(틀이 이미 읽은 일감을 같이 쓴다).
 */
function ProjectNavSection({ slug, onNavigate, compact = false }: { slug: string; onNavigate?: () => void; compact?: boolean }) {
  const { t } = useTranslation(['common', 'workspace']);
  const projects = useProjectsQuery(slug);
  const issueMatch = useMatch('/w/:slug/issues/:number/*');
  const issue = useIssueQuery(slug, parseIssueNumber(issueMatch?.params.number));
  const issueProject = issueMatch ? issue.data?.project.key : undefined;
  if (!projects.data || projects.data.length === 0) {
    return null;
  }
  const itemSx = navItemSx(compact);
  return (
    <List dense subheader={<SectionHeader title={t('nav.sectionProjects')} compact={compact} />} sx={{ px: 1, mt: compact ? 0 : 1 }}>
      {projects.data.slice(0, SIDEBAR_PROJECTS).map((project) => (
        <CompactTip key={project.id} compact={compact} title={project.name}>
          <ListItemButton
            component={NavLink}
            to={projectPath(slug, project.key)}
            onClick={onNavigate}
            aria-label={compact ? project.name : undefined}
            className={project.key === issueProject ? 'active' : undefined}
            sx={itemSx}
          >
            <ListItemIcon sx={{ minWidth: compact ? 0 : 34, color: 'inherit' }}>
              {compact ? (
                // 아이콘이 모두 같으면 접었을 때 구별이 안 된다 — 이름 첫 글자로 보인다
                <Avatar variant="rounded" sx={{ width: 24, height: 24, fontSize: 12, fontWeight: 700, bgcolor: 'action.selected', color: 'inherit' }}>
                  {Array.from(project.name.trim())[0]?.toUpperCase() ?? '?'}
                </Avatar>
              ) : project.visibility === 'RESTRICTED' ? (
                <LockRounded fontSize="small" />
              ) : (
                <AssignmentRounded fontSize="small" />
              )}
            </ListItemIcon>
            {!compact && (
              <HoverTip title={project.name} placement="right">
                <ListItemText primary={project.name} slotProps={{ primary: { noWrap: true, sx: { fontWeight: 600, fontSize: 14 } } }} />
              </HoverTip>
            )}
          </ListItemButton>
        </CompactTip>
      ))}
      {!compact && projects.data.length > SIDEBAR_PROJECTS && (
        <ListItemButton component={RouterLink} to={villagePath(slug)} onClick={onNavigate} sx={itemSx}>
          <ListItemText
            primary={t('workspace:projects.sidebarAll')}
            slotProps={{ primary: { sx: { fontSize: 13, pl: '34px' } } }}
          />
        </ListItemButton>
      )}
    </List>
  );
}

/** 사이드바 — 메뉴는 routes.tsx 표에서, 보이는 항목은 서버가 준 내 권한 · 플랫폼 역할로 거른다(표시만). */
function SystemAreaLabel() {
  const { t } = useTranslation();
  return (
    <Stack
      direction="row"
      spacing={1.25}
      sx={{ alignItems: 'center', p: 1, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
    >
      <Box
        sx={{
          width: 32,
          height: 32,
          borderRadius: 1,
          display: 'grid',
          placeItems: 'center',
          bgcolor: 'action.selected',
          color: 'primary.main',
          flexShrink: 0,
        }}
      >
        <AdminPanelSettingsRounded fontSize="small" />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2" noWrap>
          {t('nav.systemArea')}
        </Typography>
        <Typography variant="caption" noWrap sx={{ color: 'text.secondary', display: 'block' }}>
          {t('nav.systemAreaHint')}
        </Typography>
      </Box>
    </Stack>
  );
}

/**
 * 사이드바 안 — 넓은 화면에서는 접을 수 있다(compact: 아이콘만, 이름은 도구 설명).
 * @param onToggle 접기 · 펼치기 단추를 누를 때(넓은 화면에서만 준다)
 */
function SidebarContent({ onNavigate, compact = false, onToggle }: { onNavigate?: () => void; compact?: boolean; onToggle?: () => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const match = useMatch('/w/:slug/*');
  // 시스템 관리자 계정에는 워크스페이스가 없다 — 워크스페이스 메뉴 · 전환 단추를 그리지 않고, 묻지도 않는다
  const systemAdmin = isSystemAdmin(me);
  const slug = systemAdmin ? null : (match?.params.slug ?? me.landingWorkspace);
  const workspace = useWorkspaceQuery(slug ?? undefined);
  const permissions = workspace.data?.myPermissions ?? [];

  const workspaceItems: NavItem[] = slug
    ? workspaceRoutes
        .filter((r) => r.nav && routeAllowed(r, permissions))
        .map((r) => ({ to: workspacePath(slug, r), meta: r.nav as NavMeta }))
    : [];
  const platformItems: NavItem[] = platformRoutes
    .filter((r) => r.nav && me.platformRoles.includes(r.role))
    .map((r) => ({ to: r.path, meta: r.nav as NavMeta }));

  return (
    <Stack sx={{ height: '100%' }}>
      {compact ? (
        <Stack spacing={1} sx={{ alignItems: 'center', pt: 2, pb: 1 }}>
          <BrandMark size={30} />
          <Tooltip title={t('nav.expandMenu')} placement="right">
            <IconButton size="small" onClick={onToggle} aria-label={t('nav.expandMenu')} aria-expanded={false}>
              <KeyboardDoubleArrowRightRounded fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      ) : (
        <Stack direction="row" sx={{ alignItems: 'center', pl: 2.5, pr: 1, pt: 2.5, pb: 2 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Brand size={30} />
          </Box>
          {onToggle && (
            <Tooltip title={t('nav.collapseMenu')}>
              <IconButton size="small" onClick={onToggle} aria-label={t('nav.collapseMenu')} aria-expanded>
                <KeyboardDoubleArrowLeftRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      )}
      <Box sx={{ px: 1.5, pb: 1, display: compact ? 'flex' : 'block', justifyContent: 'center' }}>
        {systemAdmin ? (
          compact ? (
            <Tooltip title={t('nav.systemArea')} placement="right">
              <Box sx={{ width: 40, height: 40, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: 'action.selected', color: 'primary.main' }}>
                <AdminPanelSettingsRounded fontSize="small" />
              </Box>
            </Tooltip>
          ) : (
            <SystemAreaLabel />
          )
        ) : (
          // 메뉴가 가리키는 워크스페이스(주소 → 없으면 마지막에 쓴 곳)를 전환 단추에도 똑같이 보인다
          <WorkspaceSwitcher currentSlug={slug} onNavigate={onNavigate} compact={compact} />
        )}
      </Box>
      <Box component="nav" aria-label={t('nav.mainMenu')} sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}>
        <NavSection title={t('nav.sectionWorkspace')} items={workspaceItems} onNavigate={onNavigate} compact={compact} />
        {slug && permissions.includes('workspace.read') && <ProjectNavSection slug={slug} onNavigate={onNavigate} compact={compact} />}
        {platformItems.length > 0 && (
          <Box sx={{ mt: 1 }}>
            <NavSection title={t('nav.sectionPlatform')} items={platformItems} onNavigate={onNavigate} compact={compact} />
          </Box>
        )}
      </Box>
      <Box sx={{ p: compact ? 1 : 1.5, borderTop: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', alignItems: compact ? 'center' : 'stretch' }}>
        {/* 알림 — 계정 영역 바로 위. 시스템 관리자 계정에는 알림함이 없다(api 403) */}
        {!systemAdmin && <NotificationNavItem onNavigate={onNavigate} compact={compact} />}
        <AccountMenu onNavigate={onNavigate} compact={compact} />
      </Box>
    </Stack>
  );
}

/** 로그인 뒤 모든 화면의 틀 — 넓은 화면은 고정 사이드바, 좁은 화면은 위 막대 + 서랍. 본문은 창 너비를 모두 쓴다. */
export function AppShell() {
  const { t } = useTranslation();
  const me = useMe();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const [open, setOpen] = useState(false);
  /**
   * 넓은 화면에서 주 메뉴를 아이콘만 보이게 접었는가 — 브라우저에 기억한다(2026-11-23 사용자: "왼쪽 메인 메뉴도 닫았다 열었다 하고").
   * 정한 적이 없으면 lg(1200px) 아래에서 접은 모양으로 시작한다(moai-wiki 와 같다). md(900px) 아래는 서랍이다.
   */
  const [collapsed, setCollapsed] = useState(() => {
    const saved = readSetting(storageKeys.sidebarCollapsed);
    if (saved !== null) {
      return saved === '1';
    }
    const query = theme.breakpoints.up('lg').replace(/^@media\s*/, '');
    return typeof window.matchMedia === 'function' ? !window.matchMedia(query).matches : false;
  });
  const toggle = () =>
    setCollapsed((before) => {
      writeSetting(storageKeys.sidebarCollapsed, before ? '0' : '1');
      return !before;
    });

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>
      {desktop ? (
        <Box
          component="aside"
          sx={{
            width: collapsed ? layout.sidebarCompactWidth : layout.sidebarWidth,
            flexShrink: 0,
            position: 'sticky',
            top: 0,
            height: '100dvh',
            borderRight: 1,
            borderColor: 'divider',
            bgcolor: 'background.sidebar',
            transition: theme.transitions.create('width', { duration: theme.transitions.duration.shorter }),
            overflow: 'hidden',
          }}
        >
          <SidebarContent compact={collapsed} onToggle={toggle} />
        </Box>
      ) : (
        <>
          <Box
            component="header"
            sx={{
              position: 'fixed',
              insetInline: 0,
              top: 0,
              zIndex: theme.zIndex.appBar,
              height: layout.topbarHeight,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              px: 1,
              bgcolor: 'background.paper',
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <IconButton aria-label={t('nav.openMenu')} onClick={() => setOpen(true)}>
              <MenuRounded />
            </IconButton>
            <Brand size={26} />
            {/* 서랍을 열지 않아도 읽지 않은 알림 수가 보이게 — 시스템 관리자 계정에는 없다 */}
            {!isSystemAdmin(me) && (
              <Box sx={{ ml: 'auto' }}>
                <NotificationBell />
              </Box>
            )}
          </Box>
          <Drawer
            open={open}
            onClose={() => setOpen(false)}
            slotProps={{ paper: { sx: { width: layout.sidebarWidth, bgcolor: 'background.sidebar' } } }}
          >
            <SidebarContent onNavigate={() => setOpen(false)} />
          </Drawer>
        </>
      )}
      <Box
        component="main"
        sx={{
          flex: 1,
          minWidth: 0,
          pt: desktop ? 4 : `${layout.topbarHeight + 24}px`,
          pb: 6,
          // 본문 여백 xs 16 · sm 24 · md 32 · lg 40 (moai-wiki 와 같다)
          px: { xs: 2, sm: 3, md: 4, lg: 5 },
        }}
      >
        {/* 화면 코드를 받는 동안 사이드바 · 위쪽 막대는 그대로 둔다 */}
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </Box>
      {/* 개인 설정 — 주소의 ?settings=… 가 있으면 지금 화면 위에 연다(계정 메뉴의 "개인 설정") */}
      <PersonalSettingsDialog />
    </Box>
  );
}
