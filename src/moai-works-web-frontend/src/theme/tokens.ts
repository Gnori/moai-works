/**
 * 디자인 토큰 — 스킨과 상관없이 같은 값(중립색 · 상태색 · 글꼴 · 모서리 · 크기). 스킨(주 색)은 skins.ts.
 * 화면 코드는 여기 값을 직접 쓰지 않고 MUI theme 이름(primary.main, text.secondary …)으로만 쓴다.
 *
 * 중립색 "현무암": 순회색이 아니라 파랑 쪽으로 아주 조금 기운 회색.
 */

export const neutral = {
  0: '#FFFFFF',
  25: '#FAFBFC',
  50: '#F5F7FA',
  100: '#EEF1F5',
  200: '#E2E6EC',
  300: '#CDD3DC',
  400: '#9AA3B2',
  500: '#6B7487',
  600: '#4B5468',
  700: '#353D4F',
  800: '#212837',
  850: '#191F2C',
  900: '#121722',
  950: '#0C1018',
} as const;

/** 상태색 — 라이트: light 는 연한 색조, main 은 그 위 글자색. 다크: main 이 밝다 */
export const status = {
  light: {
    success: { light: '#E5F6EC', main: '#13733A', dark: '#14532D' },
    warning: { light: '#FEF3E2', main: '#B45309', dark: '#92400E' },
    error: { light: '#FDECEC', main: '#C42B2B', dark: '#991B1B' },
    info: { light: '#E8F1FE', main: '#1D5FD6', dark: '#1E40AF' },
  },
  dark: {
    success: { main: '#4ADE80', dark: '#22C55E' },
    warning: { main: '#FBBF24', dark: '#F59E0B' },
    error: { main: '#F87171', dark: '#EF4444' },
    info: { main: '#7FB0FA', dark: '#5B94F5' },
  },
} as const;

/**
 * 코드 강조의 글자 색 — 본문의 코드 블록(Markdown 보기 화면을 만들 때 쓴다). 스킨과 상관없이 같다.
 * 코드 상자의 바탕(라이트 neutral 100 · 다크 neutral 850) 위에서 모두 WCAG AA 를 넘는다(contrast.test.ts).
 */
export const code = {
  light: {
    comment: '#57606A',
    keyword: '#CF222E',
    string: '#0A3069',
    value: '#0550AE',
    title: '#6F42C1',
    builtin: '#953800',
    tag: '#116329',
    added: '#116329',
    addedBg: '#DAFBE1',
    removed: '#82071E',
    removedBg: '#FFEBE9',
  },
  dark: {
    comment: '#9198A1',
    keyword: '#FF7B72',
    string: '#A5D6FF',
    value: '#79C0FF',
    title: '#D2A8FF',
    builtin: '#FFA657',
    tag: '#7EE787',
    added: '#AFF5B4',
    addedBg: '#033A16',
    removed: '#FFDCD7',
    removedBg: '#67060C',
  },
} as const;

export const typography = {
  fontFamily:
    "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, sans-serif",
  monoFamily: "'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, monospace",
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
} as const;

/** 사이드바 · 머리글 크기 */
export const layout = {
  sidebarWidth: 272,
  /** 접은 사이드바(아이콘만) 너비 — moai-wiki 와 같다 */
  sidebarCompactWidth: 68,
  topbarHeight: 56,
  /**
   * 본문 여백(px) — 위(넓은 화면) · 아래 · 옆 모두 24, 휴대폰(xs)의 옆만 16 (2026-12-13 일감 #1079 — 사용자 「상하단, 좌우 여백 조절해」 · 「하단 여백은 지금 엄청 넓은듯」 · 「하단 여백 지금도 높다 상단과 동일하게 맞추고 좌우 야백도」.
   * 그 전에는 위 32 · 아래 48 · 옆 lg 40). 창 높이에 맞추는 화면(오피스 장면)은 아래 여백만큼 남기고 채운다
   */
  pageTop: 24,
  pageBottom: 24,
  pageX: { xs: 16, sm: 24 },
} as const;

/**
 * 일감 상태 묶음 차트 색(공수 집계, 2026-12-07 일감 #784) — 등록 · 확인 · 진행 · 보류 · 완료 · 취소 차례로 쌓는다.
 * SVG 의 fill 에는 CSS 변수를 쓸 수 없어 차트가 밝기별 값을 직접 읽는다(ChartCanvas 와 같은 까닭).
 * dataviz 검사 도구(validate_palette.js)로 쌓는 이웃끼리 검사했다 — 라이트(바탕 #FFFFFF) 색각 이상 ΔE 11.8 · 보통 시각 23.8,
 * 다크(바탕 neutral 900) 10.1 · 21.1. 라이트의 노랑 · 청록 · 분홍은 바탕 대비 3:1 아래라 범례 · 표에 수를 글로 함께 적는다.
 */
export const statusGroupChart = {
  light: { registered: '#257de0', review: '#f2a600', progress: '#00b894', hold: '#6a4ce2', done: '#008a17', cancelled: '#ee7fac' },
  dark: { registered: '#338ced', review: '#d28e05', progress: '#00a888', hold: '#9887ef', done: '#0aac23', cancelled: '#e24d8b' },
} as const;

/**
 * 회사 빌리지 · 팀 사무실 장면 색(2026-12-13 일감 #1058) — 그림(사무실 · 마을) 위에 얹는 표시라 밝기와 상관없이 같은 값이다.
 * 유리 패널 · 글자는 theme 의 background · text 를 쓴다(다크에서 따라 바뀐다). 상태 점은 이름표(흰 · 빨강 바탕) 위에서 읽힌다.
 */
export const officeScene = {
  /** 에이전트 상태 점 — 쏠림 · 일하는 중 · 막힘 · 대기 · 쉬는 중 */
  mood: { OVERLOADED: '#D92D20', WORKING: '#12A150', BLOCKED: '#DC8A0E', WAITING: '#98A2B3', IDLE: '#C9CED6' },
  /** 관리자(사람) 표시 · 확인 대기 수 */
  manager: '#7C3AED',
  review: '#5B21B6',
  overdue: '#B54708',
  /** 이름표 · 말풍선의 흰 글자 */
  onColor: '#FFFFFF',
  /** 그림이 아직 오지 않았을 때 테마별 바탕 · 마을 잔디 */
  theme: { neon: '#2A2F4F', library: '#3E5141', loft: '#9C5B45', nordic: '#E9E4DA', greenhouse: '#8FA88A' },
  grass: '#BFD8A8',
  /** 장면 위 그림자 · 가림 */
  shadow: 'rgba(18,23,34,.16)',
  boothLabel: 'rgba(18,23,34,.45)',
  backdrop: 'rgba(12,16,24,.18)',
  /**
   * 다크 모드의 저녁 장면(사용자 「다크 모드일때 색감이 너무 안맞아 라이트 모드에 맞게 화사하지?」) — 낮 그림을 어둡게 · 덜 쨍하게 하고 푸른 저녁빛을 얹는다.
   * 사람 · 건물은 바탕보다 덜 어둡게(눈에 띄게), 일하는 팀 건물은 불 켜진 듯 더 밝게. 이름표 · HUD 는 건드리지 않는다
   */
  night: {
    ground: 'brightness(.6) saturate(.78) contrast(1.06)',
    tint: 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(56,78,150,.16), rgba(10,14,32,.5))',
    /** 실내(팀 사무실) — 조명을 켠 저녁 방: 덜 어둡게 · 따뜻한 가운데 빛 · 가장자리만 어둡게(푸른빛을 얹으면 크림색 벽이 탁한 회색이 된다) */
    room: 'brightness(.7) saturate(.92) sepia(.12)',
    roomTint: 'radial-gradient(ellipse 75% 70% at 50% 40%, rgba(255,196,130,.07), rgba(14,12,24,.5))',
    sprite: 'brightness(.84) saturate(.9)',
    lit: 'brightness(.9) saturate(.95)',
    dim: 'saturate(.45) brightness(.62)',
  },
  /** 모듈 × 에이전트 칸(진하기는 수에 따라) — rgb 만 */
  heatRgb: '43,79,182',
  /** 열린 일감 상태 막대 — 등록 · 요구사항 확인 · 요구사항 확인완료 · 진행 · 테스트 · 확인요청 · 확인완료 · 보류 */
  status: {
    NEW: '#C9CED6',
    REQUIREMENT_REVIEW: '#A78BFA',
    REQUIREMENT_CONFIRMED: '#6EE7B7',
    IN_PROGRESS: '#2B4FB6',
    TESTING: '#1D7FA6',
    REVIEW: '#7C3AED',
    CONFIRMED: '#12A150',
    ON_HOLD: '#DC8A0E',
  },
} as const;
