/**
 * 브라우저 저장소 — 화면 설정(언어 · 색 · 밝기 · 목록에 보일 칸)만 둔다. 토큰 · 개인 정보는 절대 넣지 않는다(SECURITY.md §9).
 * 개인 창 · 막힌 저장소에서는 읽기 · 쓰기가 실패할 수 있으므로 늘 try/catch 로 감싸고, 실패하면 기본값으로 동작한다.
 */
export const storageKeys = {
  language: 'moai-works.language',
  skin: 'moai-works.skin',
  /** 다른 탭에 로그인 · 로그아웃을 알리는 신호 (BroadcastChannel 이 없을 때). 값은 사건 종류와 시각뿐 */
  sessionSignal: 'moai-works.session-signal',
  /** 넓은 창(lg 이상)에서 왼쪽 주 메뉴를 아이콘만 보이게 접어 두었는가 ('1' · '0') — 중간 창은 늘 아이콘 막대라 쓰지 않는다(일감 #1152) */
  sidebarCollapsed: 'moai-works.sidebar-collapsed',
  /** 일감 목록 표에 보일 칸 — 칸 key 의 JSON 배열(일감 #779). 없으면 기본 칸 */
  issueColumns: 'moai-works.issue-columns',
  /** 칸반 카드 크기 — 'simple' · 'detail'(일감 #1020). 주소에 card 가 없을 때 쓴다 */
  boardCard: 'moai-works.board-card',
} as const;

export function readSetting(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSetting(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장할 수 없어도 화면은 그대로 동작한다
  }
}

export function removeSetting(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 지울 수 없어도 화면은 그대로 동작한다
  }
}
