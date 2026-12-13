import type { OfficeMood } from '@/shared/api/types';
import { officeScene } from '@/theme/tokens';

/**
 * 회사 빌리지 · 팀 사무실의 그림 고르기 (일감 #1058) — 캐릭터 · 건물 · 사무실 배경은 이름에서 정한다(해시). 사용자가 고르는 것은 나중 일감.
 * 그림은 Codex 이미지 생성으로 그린 것(docs/design/mockups/office-*)을 public/office/ 에 둔다. 숫자 · 상태는 api 가 정하고, 여기는 그림만 고른다.
 */

const BASE = `${import.meta.env.BASE_URL}office`;

/** 에이전트 캐릭터 수(agent-1 … agent-8) */
export const CAST_SIZE = 8;

/** 사무실 테마 — 건물 모양과 사무실 배경이 짝이다 */
export const themes = ['neon', 'library', 'loft', 'nordic', 'greenhouse'] as const;
export type OfficeTheme = (typeof themes)[number];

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

export function roomArt(theme: OfficeTheme): string {
  return `${BASE}/rooms/room-${theme}.webp`;
}

export function buildingArt(theme: OfficeTheme | 'empty'): string {
  return `${BASE}/village/bldg-${theme}.webp`;
}

export const villageGround = `${BASE}/village/village-ground.webp`;

/** 프로젝트 하나의 테마 — 빌리지 건물과 팀 사무실 배경이 같다(팀끼리 겹칠 수 있다 — 어디서나 같은 값이 먼저) */
export function themeOf(projectKey: string): OfficeTheme {
  return themes[nameHash(projectKey) % themes.length] ?? 'loft';
}

/**
 * 워크스페이스의 프로젝트들에 테마를 나눈다 — 다섯까지는 겹치지 않게(프로젝트 key 순으로 정해 늘 같다). 빌리지 건물과 팀 사무실 배경이
 * 같은 목록(내가 읽을 수 있는 쓰는 프로젝트)으로 정해 짝이 맞는다. 목록에 없는 key 는 해시 하나로.
 */
export function themesOf(projectKeys: string[]): (key: string) => OfficeTheme {
  const k = assign(projectKeys, themes.length);
  return (key) => {
    const i = k.get(key.toLowerCase());
    return i === undefined ? themeOf(key) : (themes[i] ?? 'loft');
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
