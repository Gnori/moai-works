import AccountCircleRounded from '@mui/icons-material/AccountCircleRounded';
import AutoStoriesRounded from '@mui/icons-material/AutoStoriesRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import HolidayVillageRounded from '@mui/icons-material/HolidayVillageRounded';
import HowToRegRounded from '@mui/icons-material/HowToRegRounded';
import KeyRounded from '@mui/icons-material/KeyRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import ManageAccountsRounded from '@mui/icons-material/ManageAccountsRounded';
import ManageSearchRounded from '@mui/icons-material/ManageSearchRounded';
import NotificationsActiveRounded from '@mui/icons-material/NotificationsActiveRounded';
import PolicyRounded from '@mui/icons-material/PolicyRounded';
import ReceiptLongRounded from '@mui/icons-material/ReceiptLongRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import ShieldRounded from '@mui/icons-material/ShieldRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import VpnKeyRounded from '@mui/icons-material/VpnKeyRounded';
import WorkspacesRounded from '@mui/icons-material/WorkspacesRounded';
import { lazy, type ComponentType, type ReactNode } from 'react';

import { importWithReload } from '@/shared/lib/chunk-reload';
import type { PermissionCode } from '@/shared/api/types';
import type koCommon from '@/shared/i18n/resources/ko/common.json';

/**
 * 화면 주소의 정본 — 라우터(router.tsx)와 사이드바 메뉴(AppShell)가 모두 이 표에서 만들어진다.
 * 접근 조건(access)도 여기 한 곳에 적는다. 화면 가드는 표시만 막고, 실제 판정은 api 가 한다.
 *
 * 새 화면을 더할 때: 이 표에 한 줄 + 리소스(nav 이름) — 라우터 · 메뉴 · 가드는 따라 생긴다.
 * 화면은 {@link page} 로 넣는다 — 그 화면에 들어갈 때 코드를 내려받는다(경로 단위 코드 분할).
 */

/**
 * 화면 하나를 따로 내려받는 조각으로 만든다. 받는 동안에는 배치(AppShell · WorkspaceLayout · AuthLayout)의
 * Suspense 가 "불러오는 중"을 보인다.
 *
 * @param load 화면 모듈을 가져오는 함수 — 반드시 `() => import('…')` 꼴로 적는다(번들러가 여기서 조각을 나눈다)
 * @param pick 모듈에서 화면 컴포넌트를 고른다
 */
function page<M>(load: () => Promise<M>, pick: (module: M) => ComponentType): ReactNode {
  // 새 판이 나와 옛 조각이 없으면 한 번 새로 고친다(chunk-reload)
  const Page = lazy(async () => ({ default: pick(await importWithReload(load)) }));
  return <Page />;
}

export type NavLabel = keyof typeof koCommon.nav;

export interface NavMeta {
  label: NavLabel;
  icon: ReactNode;
  /** 정확히 이 주소일 때만 강조 (홈) */
  end?: boolean;
  /** 사이드바에서 이 묶음 아래 하위 메뉴로 넣는다 — manage: 「관리」(일감 #1074) */
  group?: 'manage';
  /** 이 메뉴 주소 아래의 다른 화면에서도 강조한다(react-router 주소 꼴, 메뉴 주소에 이어 붙인다) — 오피스 빌리지: 프로젝트 · 일감 하나(일감 #1076) */
  alsoActive?: string[];
}

/** /w/:slug 아래 화면 — path '' 는 워크스페이스 홈 */
export interface WorkspaceRoute {
  path: string;
  element: ReactNode;
  /**
   * 이 워크스페이스에서 필요한 권한 — 없으면 메뉴에서 숨기고, 주소로 들어와도 "볼 권한이 없습니다".
   * 여럿을 적으면 그 가운데 하나만 있어도 된다
   */
  permission?: PermissionCode | PermissionCode[];
  nav?: NavMeta;
  /** 이 화면을 틀로 삼아 그 안에 그리는 화면들 (틀이 Outlet 을 둔다). path '' 는 틀의 첫 화면 */
  children?: WorkspaceRoute[];
}

/** 플랫폼 관리 화면 — 렐름 역할(system-admin 등)이 필요하다 */
export interface PlatformRoute {
  path: string;
  element: ReactNode;
  role: 'system-admin' | 'security-officer';
  /** 메뉴 항목 — 없으면 메뉴에 두지 않는 하위 화면(스킬 하나 · 수정처럼 목록에서 들어가는 곳) */
  nav?: NavMeta;
}

/** 개인 설정 대화상자의 칸 — 주소의 ?settings=<key> 로 어느 화면에서든 열린다 */
export const settingsSectionKeys = ['profile', 'password', 'preferences', 'notifications', 'mcp-keys'] as const;
export type SettingsSectionKey = (typeof settingsSectionKeys)[number];

/**
 * 개인 설정의 칸 하나 — 사이드바 메뉴가 아니라 계정 메뉴의 "개인 설정"이 여는 대화상자 안에 있다(왼쪽 메뉴 · 오른쪽 내용).
 * 열린 칸은 주소에 남아(?settings=profile) 새로 고침 · 뒤로 가기 · 링크에도 같은 칸이 열린다.
 */
export interface SettingsSection {
  key: SettingsSectionKey;
  /** 칸의 내용 — 화면 머리 없이 대화상자 안에 그린다. 그 칸을 열 때 코드를 내려받는다 */
  element: ReactNode;
  nav: NavMeta;
  /** 예전 화면 주소(/me/…) — 들어오면 이 칸을 연 대화상자로 보낸다(즐겨찾기 · 링크가 깨지지 않게). 처음부터 칸이었으면 없다 */
  legacyPath?: string;
  /**
   * 워크스페이스를 쓰는 계정만 — 시스템 관리자 계정(워크스페이스 · 알림함이 없다)에는 칸을 숨긴다.
   * 알림은 워크스페이스의 일이라 시스템 관리자 계정에는 없다(api 도 막는다). 내 MCP 키는 2026-11-29 부터 시스템 관리자도 쓴다(ADR-031).
   */
  workspaceAccountOnly?: boolean;
}

/** 로그인 없이 보는 화면 (로그인한 사람은 들어갈 곳으로 보낸다) */
export interface GuestRoute {
  path: string;
  element: ReactNode;
}

export const guestRoutes: GuestRoute[] = [
  { path: '/sign-in', element: page(() => import('@/features/auth/SignInPage'), (m) => m.SignInPage) },
  { path: '/sign-up', element: page(() => import('@/features/auth/SignUpPage'), (m) => m.SignUpPage) },
  { path: '/sign-up/verify', element: page(() => import('@/features/auth/VerifyPage'), (m) => m.VerifyPage) },
  /** 비밀번호 찾기 — 이메일 → 메일 코드 + 새 비밀번호(두 번). 계정이 있는지는 화면도 api 도 드러내지 않는다(FR-WSP-006) */
  { path: '/password-reset', element: page(() => import('@/features/auth/PasswordResetPage'), (m) => m.PasswordResetRequestPage) },
  { path: '/password-reset/confirm', element: page(() => import('@/features/auth/PasswordResetPage'), (m) => m.PasswordResetConfirmPage) },
];

export const workspaceRoutes: WorkspaceRoute[] = [
  /**
   * 오피스 빌리지 — 워크스페이스 첫 화면(일감 #1073: 홈 · 빌리지 · 프로젝트 목록을 하나로). 워크스페이스 = 회사, 프로젝트 = 팀 건물(일감 #1058).
   * 보기는 주소(?view=effort · archived · info)에 남는다 — 빌리지 그림(기본, 프로젝트 목록을 겸한다) · 공수 집계 · 보관함(관리하는 사람에게만 보인다) · 회사 정보(예전 홈).
   * 건물을 누르면 그 프로젝트 홈(첫 탭이 「팀 사무실」, 일감 #1076). 어느 팀이 보이는지는 api 가 정한다.
   */
  {
    path: '',
    element: page(() => import('@/features/office/VillagePage'), (m) => m.OfficeVillagePage),
    // 사이드바의 프로젝트 칸은 없앴다(일감 #1076 — 사용자 「왼쪽 프로젝트 메뉴는 제거 해도 될것 같아」). 프로젝트 · 일감 하나를 볼 때는 이 메뉴가 강조된다
    nav: { label: 'officeVillage', icon: <HolidayVillageRounded fontSize="small" />, end: true, alsoActive: ['projects/*', 'issues/:number/*'] },
  },
  /** 예전 주소 — village(?…) · projects(?tab=archived · ?new=1)를 오피스 빌리지로 돌린다(즐겨찾기 · 글 속 링크) */
  { path: 'village', element: page(() => import('@/features/office/VillagePage'), (m) => m.LegacyVillageRedirect) },
  { path: 'projects', element: page(() => import('@/features/office/VillagePage'), (m) => m.LegacyVillageRedirect) },
  /**
   * 일감 — 워크스페이스의 일감 전부(Redmine 의 /issues 자리 — 2026-11-24 사용자: "전체 워크스페이스에서 이슈를 검색할 수도 있어야해").
   * 2026-12-13 부터 오피스 빌리지의 「일감」 탭(?view=issues, 일감 #1076 — 사용자 「오피스 빌리지 페이지에 , 빌리지, 일감, 공수집계, 보관함 탭으로」).
   * 예전 주소는 조건(?project=web&status=…)을 그대로 가져가 그 탭으로 돌린다.
   */
  { path: 'issues', element: page(() => import('@/features/office/VillagePage'), (m) => m.LegacyVillageRedirect) },
  /**
   * 일감 하나의 정본 주소 — 번호는 워크스페이스 안에서 하나다(2026-11-24 사용자: "워크스페이스 단위로 유니크한 번호여야해" · "레드마인을 생각하면 돼").
   * IssueLayout 이 일감을 읽어(읽을 수 없으면 서버가 404) 그 일감의 지금 프로젝트로 프로젝트 틀(메뉴 한 줄 · 내 권한)을 그린다 —
   * 다른 프로젝트로 옮기면 틀도 따라 바뀐다.
   */
  {
    path: 'issues/:number',
    element: page(() => import('@/features/issue/IssueLayout'), (m) => m.IssueLayout),
    permission: 'workspace.read',
    children: [
      { path: '', element: page(() => import('@/features/issue/IssueViewPage'), (m) => m.IssueViewPage) },
      { path: 'edit', element: page(() => import('@/features/issue/IssueEditPage'), (m) => m.IssueEditPage) },
      // 예전 리비전 화면 주소 — 일감 보기의 리비전 탭(?tab=revisions)으로 돌린다. 고른 리비전(?rev=5&from=2&view=snapshot)은 그대로 가져간다(예전 링크 · 즐겨찾기)
      { path: 'history', element: page(() => import('@/features/issue/IssueHistoryRedirect'), (m) => m.IssueHistoryRedirect) },
    ],
  },
  /**
   * 예전 일감 주소(번호가 프로젝트 안 순번이던 때 — projects/:projectKey/issues/:number · /edit · /history) — 서버에 옛 번호의 지금 번호를 물어
   * 정본 주소로 돌린다(마이그레이션이 남긴 옛 번호 → 새 번호 표. 알림 메일 · 즐겨찾기 · 글 속 링크가 같은 일감으로 간다). 주소 값(?tab= …)은 그대로.
   * 프로젝트 틀 밖에 둔다 — 그 사이 일감을 다른 프로젝트로 옮겼어도 예전 프로젝트를 읽을 수 있는지와 상관없이 찾는다.
   */
  {
    path: 'projects/:projectKey/issues/:number',
    element: page(() => import('@/features/issue/LegacyIssueRedirect'), (m) => m.LegacyIssueRedirect),
    permission: 'workspace.read',
  },
  {
    path: 'projects/:projectKey/issues/:number/edit',
    element: page(() => import('@/features/issue/LegacyIssueRedirect'), (m) => m.LegacyIssueRedirect),
    permission: 'workspace.read',
  },
  {
    path: 'projects/:projectKey/issues/:number/history',
    element: page(() => import('@/features/issue/LegacyIssueRedirect'), (m) => m.LegacyIssueRedirect),
    permission: 'workspace.read',
  },
  /**
   * 프로젝트 하나 — 독자가 아니면 api 가 404 로 숨긴다. ProjectLayout 이 프로젝트를 읽어 내려주고 프로젝트 메뉴를 본문 위 한 줄로 둔다.
   * 일감 보기 · 고치기는 워크스페이스 주소(issues/:number)에 있다. 새 일감만 프로젝트 주소다(만들 프로젝트를 정한다).
   * 일감을 만들고 고칠 수 있는지는 서버가 준 이 프로젝트의 내 권한 · 할 수 있는 일로 단추만 가린다(판정은 api).
   */
  {
    path: 'projects/:projectKey',
    element: page(() => import('@/features/project/ProjectLayout'), (m) => m.ProjectLayout),
    permission: 'workspace.read',
    children: [
      { path: '', element: page(() => import('@/features/project/ProjectHomePage'), (m) => m.ProjectHomePage) },
      { path: 'issues/new', element: page(() => import('@/features/issue/NewIssuePage'), (m) => m.NewIssuePage) },
      // 프로젝트 역할 — 보기는 독자 누구나, 주고 빼기는 project.manage(화면이 이 프로젝트의 내 권한으로 단추를 가린다)
      { path: 'members', element: page(() => import('@/features/project/ProjectMembersPage'), (m) => m.ProjectMembersPage) },
      // 유형별 일감 템플릿 — 보기는 독자 누구나(실제로 쓰이는 것 · 출처), 덮어쓰기 · 되돌리기는 project.manage(메뉴도 그 사람에게만)
      { path: 'templates', element: page(() => import('@/features/project/ProjectTemplatesPage'), (m) => m.ProjectTemplatesPage) },
      // 프로젝트 모듈(일감 #27) — 보기는 독자 누구나, 더하기 · 고치기 · 순서 · 쓰지 않음은 project.manage(메뉴도 그 사람에게만)
      { path: 'modules', element: page(() => import('@/features/project/ProjectModulesPage'), (m) => m.ProjectModulesPage) },
      // 공수 집계 — 워크스페이스 공수 집계와 같은 부품을 이 프로젝트로 정해서(독자 누구나, 판정은 api)
      // 예전 주소 — 프로젝트 공수는 프로젝트 홈의 「공수」 탭(?view=effort, 일감 #1076). 조건은 그대로 가져간다
      { path: 'effort', element: page(() => import('@/features/effort/ProjectEffortPage'), (m) => m.ProjectEffortRedirect) },
    ],
  },
  /** 공수 집계(FR-ISS-017)의 예전 주소 — 오피스 빌리지의 「공수 집계」 탭(?view=effort)으로 돌린다. 조건(?range= …)은 그대로(일감 #1073) */
  { path: 'effort', element: page(() => import('@/features/office/VillagePage'), (m) => m.LegacyVillageRedirect) },
  {
    path: 'members',
    element: page(() => import('@/features/workspace/MembersPage'), (m) => m.MembersPage),
    permission: 'member.read',
    nav: { label: 'members', icon: <GroupsRounded fontSize="small" />, group: 'manage' },
  },
  {
    path: 'requests',
    element: page(() => import('@/features/workspace/JoinRequestsPage'), (m) => m.JoinRequestsPage),
    permission: 'member.request.review',
    nav: { label: 'requests', icon: <HowToRegRounded fontSize="small" />, group: 'manage' },
  },
  {
    path: 'roles',
    element: page(() => import('@/features/workspace/RolesPage'), (m) => m.RolesPage),
    permission: 'workspace.read',
    nav: { label: 'roles', icon: <ShieldRounded fontSize="small" />, group: 'manage' },
  },
  {
    path: 'settings',
    element: page(() => import('@/features/workspace/SettingsPage'), (m) => m.SettingsPage),
    permission: 'workspace.settings.manage',
    nav: { label: 'settings', icon: <SettingsRounded fontSize="small" />, group: 'manage' },
  },
  /**
   * MCP 키 — 이 워크스페이스 멤버들의 키(만료된 것까지 발급 이력)를 보기만 한다. 기본 역할로는 소유자 · 관리자.
   * 키 받기 · 만료시키기는 키 주인이 개인 설정의 "내 MCP 키"에서 한다(키는 사용자의 것 — ADR-029).
   */
  {
    path: 'mcp-keys',
    element: page(() => import('@/features/mcp-key/WorkspaceMcpKeysPage'), (m) => m.WorkspaceMcpKeysPage),
    permission: 'mcp.key.manage',
    nav: { label: 'mcpKeys', icon: <KeyRounded fontSize="small" />, group: 'manage' },
  },
  {
    path: 'audit',
    element: page(() => import('@/features/workspace/AuditPage'), (m) => m.AuditPage),
    permission: 'audit.read',
    nav: { label: 'audit', icon: <ReceiptLongRounded fontSize="small" />, group: 'manage' },
  },
  /**
   * MCP 접근 기록 — MCP 키로 들어와 이 워크스페이스에서 쓴 요청 전부(읽기까지, FR-MCP-010). 감사 기록과 같은 audit.read.
   * 조건(키 주인 · 키 · 도구 · 작업 · 결과 · 클라이언트 · 프로젝트 · 세션 · 날짜)은 주소에 남는다.
   */
  {
    path: 'mcp-access',
    element: page(() => import('@/features/mcp-access/McpAccessLogPage'), (m) => m.McpAccessLogPage),
    permission: 'audit.read',
    nav: { label: 'mcpAccess', icon: <ManageSearchRounded fontSize="small" />, group: 'manage' },
  },
];

/** 로그인한 사람이면 누구나 (워크스페이스와 상관없음) */
export const accountRoutes: GuestRoute[] = [
  { path: '/workspaces/discover', element: page(() => import('@/features/workspace/DiscoverPage'), (m) => m.DiscoverPage) },
  { path: '/workspaces/new', element: page(() => import('@/features/workspace/CreateWorkspacePage'), (m) => m.CreateWorkspacePage) },
  /** 내 알림함 — 워크스페이스에 속하지 않는 내 화면. 메뉴 대신 사이드바의 종 모양으로 들어온다(시스템 관리자 계정에는 없다) */
  { path: '/notifications', element: page(() => import('@/features/notifications/NotificationsPage'), (m) => m.NotificationsPage) },
  /** 초대 링크 — 로그인 안 했으면 로그인(또는 가입) 뒤 여기로 돌아온다 */
  { path: '/invitations/:token', element: page(() => import('@/features/invitations/InvitationPage'), (m) => m.InvitationPage) },
];

/**
 * 개인 설정의 칸 — 이 순서로 왼쪽 메뉴에 놓인다. 내 프로필 · 비밀번호 · 화면 설정 · 내 MCP 키는 누구나(시스템 관리자 계정도 —
 * 내 MCP 키는 2026-11-29 ADR-031 부터, 그 키는 시스템 관리 입구에서만 일한다), 알림 설정은 워크스페이스를 쓰는 계정만
 */
export const settingsSections: SettingsSection[] = [
  {
    key: 'profile',
    element: page(() => import('@/features/me/ProfileSection'), (m) => m.ProfileSection),
    nav: { label: 'profile', icon: <AccountCircleRounded fontSize="small" /> },
    legacyPath: '/me/profile',
  },
  /** 비밀번호 변경(FR-WSP-006, 2026-11-24) — 현재 비밀번호 확인 · 다른 기기의 로그인 끊기. 시스템 관리자 계정도 쓴다 */
  {
    key: 'password',
    element: page(() => import('@/features/me/PasswordSection'), (m) => m.PasswordSection),
    nav: { label: 'password', icon: <LockRounded fontSize="small" /> },
  },
  {
    key: 'preferences',
    element: page(() => import('@/features/me/PreferencesSection'), (m) => m.PreferencesSection),
    nav: { label: 'preferences', icon: <TuneRounded fontSize="small" /> },
    legacyPath: '/me/preferences',
  },
  {
    key: 'notifications',
    element: page(() => import('@/features/notifications/NotificationSettingsSection'), (m) => m.NotificationSettingsSection),
    nav: { label: 'notificationSettings', icon: <NotificationsActiveRounded fontSize="small" /> },
    legacyPath: '/me/notifications',
    workspaceAccountOnly: true,
  },
  {
    key: 'mcp-keys',
    element: page(() => import('@/features/mcp-key/MyMcpKeysSection'), (m) => m.MyMcpKeysSection),
    nav: { label: 'myMcpKeys', icon: <VpnKeyRounded fontSize="small" /> },
    legacyPath: '/me/mcp-keys',
  },
];

/** 개인 설정의 칸을 주소에 적는 이름 (?settings=profile) */
export const SETTINGS_PARAM = 'settings';

/** 내 알림함 (사이드바의 종 모양이 여기로 간다) */
export const notificationsPath = '/notifications';

export const platformRoutes: PlatformRoute[] = [
  {
    path: '/admin/signup-policy',
    element: page(() => import('@/features/admin/SignupPolicyPage'), (m) => m.SignupPolicyPage),
    role: 'system-admin',
    nav: { label: 'signupPolicy', icon: <PolicyRounded fontSize="small" /> },
  },
  {
    path: '/admin/accounts',
    element: page(() => import('@/features/admin/AccountsPage'), (m) => m.AccountsPage),
    role: 'system-admin',
    nav: { label: 'accounts', icon: <ManageAccountsRounded fontSize="small" /> },
  },
  /** 워크스페이스 관리 — 이름 · 주소 · 소유자 · 멤버 수 · 상태까지(내용은 안 봄). 팀 워크스페이스 사용 중지 · 다시 사용 · 삭제(사용 중지한 뒤에만) */
  {
    path: '/admin/workspaces',
    element: page(() => import('@/features/admin/WorkspacesPage'), (m) => m.WorkspacesPage),
    role: 'system-admin',
    nav: { label: 'adminWorkspaces', icon: <WorkspacesRounded fontSize="small" /> },
  },
  /**
   * Agent 스킬(일감 #30) — 목록 · 새 스킬 · 스킬 하나(내용 · 리비전 탭) · 수정. 쓰기는 시스템 관리자만(api 가 판정), 읽기는 누구나(Agent 는 MCP).
   * 하위 화면 주소는 이름 앞에 고정 낱말(view · edit)을 둬서 스킬 이름이 new 여도 부딪히지 않는다.
   */
  {
    path: '/admin/skills',
    element: page(() => import('@/features/admin/skills/SkillsPage'), (m) => m.SkillsPage),
    role: 'system-admin',
    nav: { label: 'skills', icon: <AutoStoriesRounded fontSize="small" /> },
  },
  { path: '/admin/skills/new', element: page(() => import('@/features/admin/skills/SkillFormPage'), (m) => m.NewSkillPage), role: 'system-admin' },
  { path: '/admin/skills/view/:name', element: page(() => import('@/features/admin/skills/SkillViewPage'), (m) => m.SkillViewPage), role: 'system-admin' },
  { path: '/admin/skills/edit/:name', element: page(() => import('@/features/admin/skills/SkillFormPage'), (m) => m.EditSkillPage), role: 'system-admin' },
];

/** Agent 스킬 목록. deleted 면 지운 것까지 보이는 목록(?deleted=1) */
export function skillsPath(options: { deleted?: boolean } = {}): string {
  return options.deleted ? '/admin/skills?deleted=1' : '/admin/skills';
}

export const newSkillPath = '/admin/skills/new';

/**
 * 스킬 하나 — 내용 탭. tab 이 'revisions' 면 리비전 탭(rev · from · view 로 고른 리비전 · 비교할 리비전 · 전체 보기, 일감 리비전 탭과 같은 주소 모양).
 */
export function skillPath(
  name: string,
  options: { tab?: 'revisions'; rev?: number; from?: number; view?: 'snapshot' } = {},
): string {
  const params = new URLSearchParams();
  if (options.tab) {
    params.set('tab', options.tab);
  }
  if (options.rev !== undefined) {
    params.set('rev', String(options.rev));
  }
  if (options.from !== undefined) {
    params.set('from', String(options.from));
  }
  if (options.view) {
    params.set('view', options.view);
  }
  const query = params.toString();
  return `/admin/skills/view/${encodeURIComponent(name)}${query ? `?${query}` : ''}`;
}

export function skillEditPath(name: string): string {
  return `/admin/skills/edit/${encodeURIComponent(name)}`;
}

/** 시스템 관리자 계정이 들어가는 첫 화면 */
export const systemHomePath = '/admin/accounts';

export function workspacePath(slug: string, route: Pick<WorkspaceRoute, 'path'>): string {
  return route.path ? `/w/${slug}/${route.path}` : `/w/${slug}`;
}

/** 오피스 빌리지의 보기 — 빌리지 그림(기본) · 일감 · 공수 집계 · 보관함 (일감 #1073 · #1076) */
export type VillageView = 'village' | 'issues' | 'effort' | 'archived';

/** 오피스 빌리지 — 워크스페이스 첫 화면(일감 #1058 · #1073). view 를 주면 그 보기로 연다 */
export function villagePath(slug: string, view: VillageView = 'village'): string {
  return view === 'village' ? `/w/${slug}` : `/w/${slug}?view=${view}`;
}

/** 프로젝트 하나의 홈 (일감 목록). search 를 주면 그 목록 조건(?status=…)으로 연다 */
export function projectPath(slug: string, projectKey: string, search?: string): string {
  return `/w/${slug}/projects/${encodeURIComponent(projectKey)}${search ? `?${search}` : ''}`;
}

/** 프로젝트 홈의 「목록」 탭(일감 목록) — 첫 탭은 팀 사무실이라(일감 #1076) 목록은 view=list. search 를 주면 그 목록 조건으로 연다 */
export function projectIssuesPath(slug: string, projectKey: string, search?: string): string {
  return projectPath(slug, projectKey, search ? `view=list&${search}` : 'view=list');
}

/** 프로젝트 역할(멤버) */
export function projectMembersPath(slug: string, projectKey: string): string {
  return `${projectPath(slug, projectKey)}/members`;
}

export function projectTemplatesPath(slug: string, projectKey: string): string {
  return `${projectPath(slug, projectKey)}/templates`;
}

/** 프로젝트 모듈 (일감의 관련 모듈로 고르는 목록) */
export function projectModulesPath(slug: string, projectKey: string): string {
  return `${projectPath(slug, projectKey)}/modules`;
}

/** 프로젝트의 공수 집계 — 프로젝트 홈의 「공수」 탭(?view=effort, 일감 #1076). search 를 주면 그 조건(?range=…&groupBy=…)으로 연다 */
export function projectEffortPath(slug: string, projectKey: string, search?: string): string {
  return projectPath(slug, projectKey, search ? `view=effort&${search}` : 'view=effort');
}

/**
 * 워크스페이스의 일감 목록 (읽을 수 있는 프로젝트 모두). search 를 주면 그 조건(?project=…&status=…)으로 연다
 */
export function workspaceIssuesPath(slug: string, search?: string): string {
  return `/w/${slug}?view=issues${search ? `&${search}` : ''}`;
}

/** 일감 보기 — 정본 주소. 번호는 워크스페이스 안에서 하나라 프로젝트가 주소에 없다(옮겨도 주소가 그대로다) */
export function issuePath(slug: string, number: number): string {
  return `/w/${slug}/issues/${number}`;
}

/** 일감 고치기 */
export function issueEditPath(slug: string, number: number): string {
  return `${issuePath(slug, number)}/edit`;
}

/**
 * 일감 보기의 리비전 탭(?tab=revisions). rev 를 주면 그 리비전을, from 도 주면 그 두 리비전의 차이를 연다(from 이 없으면 바로 앞 리비전과).
 * view 가 'snapshot' 이면 그 리비전 전체를 연다. 예전 주소 issues/:number/history 는 이리로 돌린다.
 */
export function issueRevisionsPath(slug: string, number: number, options: { rev?: number; from?: number; view?: 'snapshot' } = {}): string {
  const params = new URLSearchParams({ tab: 'revisions' });
  if (options.rev !== undefined) {
    params.set('rev', String(options.rev));
  }
  if (options.from !== undefined) {
    params.set('from', String(options.from));
  }
  if (options.view) {
    params.set('view', options.view);
  }
  return `${issuePath(slug, number)}?${params.toString()}`;
}

/** 새 일감. parent 를 주면 그 일감 아래에 만든다 */
export function newIssuePath(slug: string, projectKey: string, parent?: number | null): string {
  return `${projectPath(slug, projectKey)}/issues/new${parent ? `?parent=${parent}` : ''}`;
}

/**
 * 감사 기록 — 조건(사람 · 동작 이름 또는 묶음)을 주소에 담아 연다. 예: 한 사람의 MCP 키 기록
 * auditPath(slug, { person: ownerId, action: 'mcp.key' }) → /w/{slug}/audit?person=…&action=mcp.key
 */
export function auditPath(slug: string, filters: { person?: string; action?: string } = {}): string {
  const params = new URLSearchParams();
  if (filters.person) {
    params.set('person', filters.person);
  }
  if (filters.action) {
    params.set('action', filters.action);
  }
  const query = params.toString();
  return `/w/${slug}/audit${query ? `?${query}` : ''}`;
}

/**
 * MCP 접근 기록 — 조건(키 · 키 주인)을 주소에 담아 연다. 예: 워크스페이스 MCP 키 화면의 "접근 기록" 링크
 * mcpAccessPath(slug, { key: keyId }) → /w/{slug}/mcp-access?key=…
 */
export function mcpAccessPath(slug: string, filters: { key?: string; person?: string } = {}): string {
  const params = new URLSearchParams();
  if (filters.person) {
    params.set('person', filters.person);
  }
  if (filters.key) {
    params.set('key', filters.key);
  }
  const query = params.toString();
  return `/w/${slug}/mcp-access${query ? `?${query}` : ''}`;
}

/**
 * 개인 설정의 칸이 이 계정에 보이는가. systemAdmin 은 서버가 준 플랫폼 역할로 정한 값(isSystemAdmin(me)) —
 * 화면이 권한 규칙을 다시 계산하지 않는다.
 */
export function settingsSectionAllowed(section: Pick<SettingsSection, 'workspaceAccountOnly'>, systemAdmin: boolean): boolean {
  return !(section.workspaceAccountOnly && systemAdmin);
}

function isSettingsSection(value: string): value is SettingsSectionKey {
  return (settingsSectionKeys as readonly string[]).includes(value);
}

/** 주소에서 열린 개인 설정 칸 — 없으면 null(닫힘), 모르는 값이면 첫 칸(내 프로필) */
export function readSettingsSection(params: URLSearchParams): SettingsSectionKey | null {
  const value = params.get(SETTINGS_PARAM);
  if (value === null) {
    return null;
  }
  return isSettingsSection(value) ? value : 'profile';
}

/** 지금 주소의 검색 조건(?a=1)에 개인 설정 칸을 넣거나(열기 · 칸 바꾸기) 뺀다(null — 닫기). 다른 조건은 그대로 둔다 */
export function withSettings(search: string, section: SettingsSectionKey | null): string {
  const params = new URLSearchParams(search);
  if (section) {
    params.set(SETTINGS_PARAM, section);
  } else {
    params.delete(SETTINGS_PARAM);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** 이 화면에 들어갈 수 있는가 — 권한 조건이 여럿이면 하나만 있어도 된다 */
export function routeAllowed(route: Pick<WorkspaceRoute, 'permission'>, permissions: readonly PermissionCode[]): boolean {
  if (!route.permission) {
    return true;
  }
  const needed = Array.isArray(route.permission) ? route.permission : [route.permission];
  return needed.some((p) => permissions.includes(p));
}
