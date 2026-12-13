import type { OfficeMood } from '@/shared/api/types';
import { officeScene } from '@/theme/tokens';

/**
 * 회사 빌리지 · 팀 사무실의 그림 고르기 (일감 #1058) — 캐릭터 · 건물 · 사무실 배경은 이름에서 정한다(해시). 사용자가 고르는 것은 나중 일감.
 * 그림은 Codex 이미지 생성으로 그린 것(docs/design/mockups/office-*)을 public/office/ 에 둔다. 숫자 · 상태는 api 가 정하고, 여기는 그림만 고른다.
 */

const BASE = `${import.meta.env.BASE_URL}office`;

/** 에이전트 캐릭터 수(agent-1 … agent-8) */
export const CAST_SIZE = 8;

/** 사무실 테마 — 건물 모양과 사무실 배경이 짝이다. api 의 OfficeScene.THEMES 와 같은 차례(일감 #1093 에 카페 · 한옥 · 랩을 더함) */
export const themes = ['neon', 'library', 'loft', 'nordic', 'greenhouse', 'cafe', 'hanok', 'lab'] as const;
export type OfficeTheme = (typeof themes)[number];

/** 빌리지 바탕 — 봄 잔디(기본) · 가을 · 겨울 · 바닷가. api 의 OfficeScene.GROUNDS 와 같은 차례 */
export const grounds = ['meadow', 'autumn', 'winter', 'harbor'] as const;
export type VillageGround = (typeof grounds)[number];

export function isTheme(value: string | null | undefined): value is OfficeTheme {
  return !!value && (themes as readonly string[]).includes(value);
}

export function isGround(value: string | null | undefined): value is VillageGround {
  return !!value && (grounds as readonly string[]).includes(value);
}

/** 그림이 아직 오지 않았을 때의 바탕색 */
export const themeColor: Record<OfficeTheme, string> = officeScene.theme;

const moodFile: Record<OfficeMood, string> = {
  OVERLOADED: 'over',
  WORKING: 'work',
  BLOCKED: 'blocked',
  WAITING: 'wait',
  IDLE: 'idle',
};

/** 상태 점 색 — 쏠림 빨강 · 일하는 중 초록 · 막힘 주황 · 대기 · 쉬는 중 회색. 관리자는 보라 */
export const moodColor: Record<OfficeMood, string> = officeScene.mood;
export const managerColor: string = officeScene.manager;

/** FNV-1a 32비트 — 같은 이름은 어디서나 같은 값 */
export function nameHash(value: string): number {
  let h = 0x811c9dc5;
  for (const ch of value.toLowerCase()) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * 이름들에 그림 번호를 나눈다 — 각자 해시가 가리키는 번호를 바라되, 이미 쓰였으면 다음 빈 번호(이름순으로 정해 늘 같다).
 * 그림보다 이름이 많으면 다시 겹쳐 쓴다.
 *
 * @returns 이름(소문자) → 0 … size-1
 */
export function assign(names: string[], size: number): Map<string, number> {
  const out = new Map<string, number>();
  const sorted = [...new Set(names.map((n) => n.toLowerCase()))].sort();
  let used = new Set<number>();
  for (const name of sorted) {
    if (used.size >= size) {
      used = new Set();
    }
    let k = nameHash(name) % size;
    while (used.has(k)) {
      k = (k + 1) % size;
    }
    used.add(k);
    out.set(name, k);
  }
  return out;
}

export function agentArt(cast: number, mood: OfficeMood): string {
  return `${BASE}/chars/agent-${cast + 1}-${moodFile[mood]}.webp`;
}

export function agentAvatar(cast: number): string {
  return `${BASE}/chars/agent-${cast + 1}-avatar.webp`;
}

/** 관리자(사람) — 두 캐릭터(a · b). busy 면 확인요청을 쥐고 있다 */
export function managerArt(index: number, busy: boolean): string {
  return `${BASE}/chars/manager-${index % 2 === 0 ? 'a' : 'b'}-${busy ? 'busy' : 'normal'}.webp`;
}

export function managerAvatar(index: number): string {
  return `${BASE}/chars/manager-${index % 2 === 0 ? 'a' : 'b'}-avatar.webp`;
}

/** 밤 그림은 같은 구도의 -night 판 — 다크 모드에서 쓴다 */
const night = (on: boolean) => (on ? '-night' : '');

export function roomArt(theme: OfficeTheme, dark = false): string {
  return `${BASE}/rooms/room-${theme}${night(dark)}.webp`;
}

export function buildingArt(theme: OfficeTheme | 'empty', dark = false): string {
  return `${BASE}/village/bldg-${theme}${night(dark)}.webp`;
}

/** 빌리지 바탕 — 고르지 않았으면 봄 잔디 */
export function groundArt(ground: string | null | undefined, dark = false): string {
  const g = isGround(ground) ? ground : 'meadow';
  return `${BASE}/village/village-ground${g === 'meadow' ? '' : `-${g}`}${night(dark)}.webp`;
}

/**
 * 그림을 받지 못했을 때 — 밤 그림이면 같은 곳의 낮 그림으로(밤 그림이 아직 없는 테마도 깨지지 않게), 낮 그림도 없으면 숨겨 바탕색이 보이게
 */
export function artFallback(img: HTMLImageElement): void {
  const src = img.getAttribute('src') ?? '';
  if (src.includes('-night.webp')) {
    img.setAttribute('src', src.replace('-night.webp', '.webp'));
  } else {
    img.style.visibility = 'hidden';
  }
}

/** 고르기 칸의 작은 그림 */
export function roomThumb(theme: OfficeTheme): string {
  return `${BASE}/rooms/thumb-${theme}.webp`;
}

export function groundThumb(ground: VillageGround): string {
  return `${BASE}/village/thumb-${ground}.webp`;
}

/** 프로젝트 하나의 테마 — 빌리지 건물과 팀 사무실 배경이 같다(팀끼리 겹칠 수 있다 — 어디서나 같은 값이 먼저) */
export function themeOf(projectKey: string): OfficeTheme {
  return themes[nameHash(projectKey) % themes.length] ?? 'loft';
}

/**
 * 워크스페이스의 프로젝트들에 테마를 나눈다 — 고른 프로젝트(officeTheme, 일감 #1093)는 그것, 고르지 않은 프로젝트는 고른 것들이 쓰지 않은 테마에서
 * 겹치지 않게(프로젝트 key 순으로 정해 늘 같다. 모자라면 다시 겹친다). 빌리지 건물과 팀 사무실 배경이 같은 목록으로 정해 짝이 맞는다.
 * 목록에 없는 key 는 해시 하나로.
 */
export function themesOf(projects: { key: string; officeTheme?: string | null }[]): (key: string) => OfficeTheme {
  const chosen = new Map<string, OfficeTheme>();
  for (const p of projects) {
    if (isTheme(p.officeTheme)) {
      chosen.set(p.key.toLowerCase(), p.officeTheme);
    }
  }
  const taken = new Set(chosen.values());
  const free = themes.filter((t) => !taken.has(t));
  const pool = free.length > 0 ? free : [...themes];
  const auto = assign(
    projects.map((p) => p.key).filter((k) => !chosen.has(k.toLowerCase())),
    pool.length,
  );
  return (key) => {
    const k = key.toLowerCase();
    const picked = chosen.get(k);
    if (picked) {
      return picked;
    }
    const i = auto.get(k);
    return i === undefined ? themeOf(key) : (pool[i] ?? 'loft');
  };
}

/**
 * 이름표를 짧게 — 팀 에이전트 이름의 절반 이상(둘 이상)이 같은 첫 마디(예: `echomind-`)로 시작하면 그 이름들에서 뗀다.
 * 떼면 남는 것이 없으면 그대로. 온 이름은 툴팁 · 패널에 있다.
 */
export function shortNames(names: string[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const n of names) {
    const cut = n.indexOf('-');
    if (cut > 0) {
      const head = n.slice(0, cut + 1).toLowerCase();
      counts.set(head, (counts.get(head) ?? 0) + 1);
    }
  }
  let prefix = '';
  let best = 0;
  for (const [head, c] of counts) {
    if (c >= 2 && c * 2 >= names.length && c > best) {
      prefix = head;
      best = c;
    }
  }
  const out = new Map<string, string>();
  for (const n of names) {
    const rest = prefix && n.toLowerCase().startsWith(prefix) ? n.slice(prefix.length) : n;
    out.set(n, rest || n);
  }
  return out;
}
