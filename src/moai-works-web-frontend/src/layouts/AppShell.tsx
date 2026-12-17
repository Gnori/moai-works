import AdminPanelSettingsRounded from '@mui/icons-material/AdminPanelSettingsRounded';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import KeyboardDoubleArrowLeftRounded from '@mui/icons-material/KeyboardDoubleArrowLeftRounded';
import MenuRounded from '@mui/icons-material/MenuRounded';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import ClickAwayListener from '@mui/material/ClickAwayListener';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import MenuList from '@mui/material/MenuList';
import Paper from '@mui/material/Paper';
import Popper from '@mui/material/Popper';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { matchPath, NavLink, Outlet, useLocation, useMatch } from 'react-router';

import {
  platformRoutes,
  routeAllowed,
  workspacePath,
  workspaceRoutes,
  type NavMeta,
} from '@/app/routes';
import { isSystemAdmin } from '@/features/auth/guards';
import { useMe } from '@/features/auth/session';
import { PersonalSettingsDialog } from '@/features/me/PersonalSettingsDialog';
import { NotificationBell, NotificationNavItem } from '@/features/notifications/NotificationBell';
import { useWorkspaceQuery } from '@/features/workspace/workspace-context';
import { readSetting, storageKeys, writeSetting } from '@/shared/lib/storage';
import { Brand, BrandMark } from '@/shared/ui/Brand';
import { LoadingState } from '@/shared/ui/States';
import { layout } from '@/theme/tokens';

import { AccountMenu } from './AccountMenu';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NavItem {
  to: string;
  meta: NavMeta;
}

/** 메뉴 묶음의 머리 — 접은 사이드바에서는 이름 대신 가는 줄로 묶음을 나눈다 */
function SectionHeader({ title, compact, plain = false }: { title: string; compact: boolean; plain?: boolean }) {
  // 접은 막대 · 워크스페이스 칸은 제목 대신 가로선(일감 #1079 — 사용자 「왼쪽 메뉴에 워크스페이스 글자 제거 하고 거기 가로 선 그어」). 칸 이름은 목록의 aria-label 로
  if (compact || plain) {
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
  const { pathname } = useLocation();
  const label = t(`nav.${item.meta.label}`);
  // 이 메뉴 아래로 치는 다른 주소(오피스 빌리지 — 프로젝트 · 일감 하나, 일감 #1076)에서도 강조한다
  const alsoActive = (item.meta.alsoActive ?? []).some((pattern) => matchPath(`${item.to}/${pattern}`, pathname));
  return (
    <CompactTip compact={compact} title={label}>
      <ListItemButton
        component={NavLink}
        to={item.to}
        end={item.meta.end}
        onClick={onNavigate}
        aria-label={compact ? label : undefined}
        className={alsoActive ? 'active' : undefined}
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
 * 펼친 사이드바는 접고 펴는 목록, 아이콘만 남긴 사이드바는 마우스를 올리면(또는 누르거나 → · Enter) 옆에 하위 메뉴가 뜬다(2026-12-13 일감 #1077 —
 * 사용자 「관리 아이콘 마우스 올리면 서브 메뉴들 나와야지」). 마우스가 아이콘 · 메뉴 밖으로 나가면 잠깐 뒤 닫는다. 지금 화면이 그 아래면 펼친 채로 열린다.
 */
function NavGroup({ label, icon, items, onNavigate, compact }: { label: string; icon: ReactElement; items: NavItem[]; onNavigate?: () => void; compact: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = inGroup(pathname, items);
  // 고른 적이 없으면 지금 화면이 그 아래일 때 펼친다
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // 키보드로 열었으면 첫 항목에 초점을 준다(마우스로 열었으면 초점을 옮기지 않는다)
  const [byKey, setByKey] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const buttonRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const expanded = chosen ?? active;
  const id = 'nav-group-manage';

  if (compact) {
    const show = (el: HTMLElement, key: boolean) => {
      window.clearTimeout(closeTimer.current);
      setByKey(key);
      setAnchor(el);
    };
    const hideSoon = () => {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(() => setAnchor(null), 200);
    };
    const hide = (refocus: boolean) => {
      window.clearTimeout(closeTimer.current);
      setAnchor(null);
      if (refocus) {
        buttonRef.current?.focus();
      }
    };
    return (
      <>
        <ListItemButton
          ref={buttonRef}
          onMouseEnter={(e) => show(e.currentTarget, false)}
          onMouseLeave={hideSoon}
          onClick={(e) => (anchor ? hide(false) : show(e.currentTarget, e.detail === 0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              show(e.currentTarget, true);
            }
          }}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={anchor ? true : undefined}
          aria-controls={anchor ? id : undefined}
          className={active ? 'active' : undefined}
          sx={navItemSx(true)}
        >
          <ListItemIcon sx={{ minWidth: 0, color: 'inherit' }}>{icon}</ListItemIcon>
        </ListItemButton>
        <Popper
          open={Boolean(anchor)}
          anchorEl={anchor}
          placement="right-start"
          modifiers={[{ name: 'offset', options: { offset: [-4, 6] } }]}
          sx={{ zIndex: (theme) => theme.zIndex.modal }}
        >
          <ClickAwayListener onClickAway={(e) => !buttonRef.current?.contains(e.target as Node) && hide(false)}>
            <Paper elevation={8} onMouseEnter={() => window.clearTimeout(closeTimer.current)} onMouseLeave={hideSoon} sx={{ minWidth: 200, py: 0.5 }}>
              <MenuList
                id={id}
                autoFocusItem={byKey}
                aria-label={label}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    hide(true);
                  } else if (e.key === 'Tab') {
                    hide(false);
                  }
                }}
                // 제목은 늘 맨 위 — sticky 면 페이지를 내린 채 열 때 화면 위에 붙으려다 목록 끝으로 밀려 내려간다(사용자 「여기 메뉴 관리 위쪽으로 올라가야지」)
                subheader={
                  <ListSubheader disableSticky sx={{ lineHeight: '32px', fontSize: 12, fontWeight: 700 }}>
                    {label}
                  </ListSubheader>
                }
              >
                {items.map((item) => (
                  <MenuItem
                    key={item.to}
                    component={NavLink}
                    to={item.to}
                    selected={inGroup(pathname, [item])}
                    onClick={() => {
                      hide(false);
                      onNavigate?.();
                    }}
                  >
                    <ListItemIcon>{item.meta.icon}</ListItemIcon>
                    {t(`nav.${item.meta.label}`)}
                  </MenuItem>
                ))}
              </MenuList>
            </Paper>
          </ClickAwayListener>
        </Popper>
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

function NavSection({
  title,
  items,
  onNavigate,
  compact = false,
  plain: noTitle = false,
}: {
  title: string;
  items: NavItem[];
  onNavigate?: () => void;
  compact?: boolean;
  plain?: boolean;
}) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return null;
  }
  const plain = items.filter((item) => !item.meta.group);
  const manage = items.filter((item) => item.meta.group === 'manage');
  return (
    <List dense aria-label={title} subheader={<SectionHeader title={title} compact={compact} plain={noTitle} />} sx={{ px: 1 }}>
      {plain.map((item) => (
        <NavRow key={item.to} item={item} onNavigate={onNavigate} compact={compact} />
      ))}
      {manage.length > 0 && (
        <NavGroup label={t('nav.manage')} icon={<AdminPanelSettingsRounded fontSize="small" />} items={manage} onNavigate={onNavigate} compact={compact} />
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
          {/* 접은 막대에서는 로고가 펼치기 단추다 — 따로 » 단추를 두지 않는다(일감 #1077, 사용자 「메뉴 펼치기는 이 상태에선 없어야지? A 아이콘 클릭하면 열리개헤」) */}
          <Tooltip title={t('nav.expandMenu')} placement="right">
            <ButtonBase onClick={onToggle} aria-label={t('nav.expandMenu')} aria-expanded={false} sx={{ borderRadius: 1.5 }}>
              <BrandMark size={30} />
            </ButtonBase>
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
        <NavSection title={t('nav.sectionWorkspace')} items={workspaceItems} onNavigate={onNavigate} compact={compact} plain />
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

/**
 * 로그인 뒤 모든 화면의 틀 — 주 메뉴는 창 너비를 따라 그 자리에서 바뀐다(2026-12-17 일감 #1152, 사용자: "왼쪽 메뉴도 반응형으로 들어갔다 나왔다 해야지").
 * - `lg`(1200px) 이상: 펼친 사이드바. 사람이 접어 두었으면 아이콘 막대(브라우저에 기억 — 넓은 창에서만 쓰는 값).
 * - `md`(900px) ~ `lg`: 아이콘 막대로 저절로 접힌다. 로고를 누르면 본문을 밀지 않고 그 위에 떠서 펼쳐지고,
 *   메뉴를 고르거나 · 바깥을 누르거나 · Esc 면 다시 접힌다(기억하지 않는다).
 * - `md` 아래: 메뉴는 숨고 위 막대의 ☰ 로 서랍을 연다.
 * 본문은 창 너비를 모두 쓴다.
 */
export function AppShell() {
  const { t } = useTranslation();
  const me = useMe();
  const theme = useTheme();
  // noSsr — 첫 그림부터 지금 너비로 그린다(아니면 잠깐 휴대폰 틀로 그렸다가 바뀐다)
  const desktop = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true });
  const wide = useMediaQuery(theme.breakpoints.up('lg'), { noSsr: true });
  const [open, setOpen] = useState(false);
  /** 넓은 창에서 사람이 접어 두었는가 — 브라우저에 기억한다(2026-11-23 사용자: "왼쪽 메인 메뉴도 닫았다 열었다 하고") */
  const [pinnedCollapsed, setPinnedCollapsed] = useState(() => readSetting(storageKeys.sidebarCollapsed) === '1');
  /** 중간 창에서 아이콘 막대를 잠깐 펼쳤는가(본문 위에 뜬다) */
  const [peek, setPeek] = useState(false);

  // 너비 단계가 바뀌면 잠깐 연 것(떠 있는 메뉴 · 서랍)은 닫는다 — 넓힌 창에 서랍이 남거나 좁힌 창에 떠 있는 메뉴가 남지 않게
  const stage = wide ? 'wide' : desktop ? 'medium' : 'narrow';
  const [shownStage, setShownStage] = useState(stage);
  if (stage !== shownStage) {
    setShownStage(stage);
    setPeek(false);
    setOpen(false);
  }

  useEffect(() => {
    if (!peek) {
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPeek(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [peek]);

  const collapsed = wide ? pinnedCollapsed : !peek;
  const toggle = () => {
    if (wide) {
      setPinnedCollapsed((before) => {
        writeSetting(storageKeys.sidebarCollapsed, before ? '0' : '1');
        return !before;
      });
    } else {
      setPeek((before) => !before);
    }
  };
  const transition = theme.transitions.create(['width', 'box-shadow'], { duration: theme.transitions.duration.shorter });

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>
      {desktop ? (
        // 바깥 틀은 본문이 비켜 줄 자리(넓은 창은 메뉴 너비, 중간 창은 늘 아이콘 막대 너비)만 잡고, 메뉴는 그 안에서 펼쳐진다
        <Box
          component="aside"
          sx={{
            width: wide && !pinnedCollapsed ? layout.sidebarWidth : layout.sidebarCompactWidth,
            flexShrink: 0,
            position: 'sticky',
            top: 0,
            height: '100dvh',
            zIndex: peek ? theme.zIndex.drawer : 'auto',
            transition,
          }}
        >
          {peek && (
            <Box
              aria-hidden
              onClick={() => setPeek(false)}
              sx={{ position: 'fixed', inset: 0, bgcolor: 'rgba(0,0,0,0.24)' }}
            />
          )}
          <Box
            sx={{
              position: 'relative',
              width: collapsed ? layout.sidebarCompactWidth : layout.sidebarWidth,
              height: '100%',
              borderRight: 1,
              borderColor: 'divider',
              bgcolor: 'background.sidebar',
              boxShadow: peek ? 8 : 'none',
              transition,
              overflow: 'hidden',
            }}
          >
            <SidebarContent compact={collapsed} onToggle={toggle} onNavigate={peek ? () => setPeek(false) : undefined} />
          </Box>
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
          // 본문 여백 — 위 · 아래 · 옆 24, 휴대폰 옆 16 (layout.page*, 일감 #1079 · moai-wiki 와 같게 맞춘다)
          pt: `${desktop ? layout.pageTop : layout.topbarHeight + layout.pageTop}px`,
          pb: `${layout.pageBottom}px`,
          px: Object.fromEntries(Object.entries(layout.pageX).map(([bp, v]) => [bp, `${v}px`])),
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
