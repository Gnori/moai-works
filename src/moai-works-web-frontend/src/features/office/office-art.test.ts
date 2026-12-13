import { describe, expect, it } from 'vitest';

import { agentArt, assign, buildingArt, CAST_SIZE, groundArt, nameHash, roomArt, shortNames, themeOf, themes, themesOf } from './office-art';

/** 그림 고르기 — 이름에서 늘 같은 그림, 한 팀 안에서는 겹치지 않게 (일감 #1058) */
describe('회사 빌리지 · 팀 사무실 그림 고르기', () => {
  it('같은 이름은 대소문자와 상관없이 같은 값이다', () => {
    expect(nameHash('Moai-Works')).toBe(nameHash('moai-works'));
    expect(themeOf('web')).toBe(themeOf('WEB'));
    expect(themes).toContain(themeOf('moai-echoworld'));
  });

  it('한 팀의 에이전트는 캐릭터가 겹치지 않고, 순서를 바꿔도 같다', () => {
    const names = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
    const one = assign(names, CAST_SIZE);
    expect(new Set(one.values()).size).toBe(8);
    expect(assign([...names].reverse(), CAST_SIZE)).toEqual(one);
  });

  it('캐릭터보다 많으면 다시 겹쳐 쓴다', () => {
    const many = assign(
      Array.from({ length: 10 }, (_, i) => `agent-${i}`),
      CAST_SIZE,
    );
    expect(many.size).toBe(10);
    expect([...many.values()].every((k) => k >= 0 && k < CAST_SIZE)).toBe(true);
  });

  it('고른 사무실 배경이 먼저, 고르지 않은 팀은 남은 배경에서 겹치지 않게 (일감 #1093)', () => {
    const projects = [
      { key: 'a', officeTheme: 'cafe' },
      { key: 'b', officeTheme: null },
      { key: 'c' },
      { key: 'd', officeTheme: 'castle' }, // 모르는 이름은 자동
    ];
    const themeFor = themesOf(projects);
    expect(themeFor('A')).toBe('cafe');
    const auto = ['b', 'c', 'd'].map((k) => themeFor(k));
    expect(auto).not.toContain('cafe');
    expect(new Set(auto).size).toBe(3);
    // 고른 것이 모든 테마를 쓰면 자동은 다시 겹쳐 쓴다
    const all = themesOf([...themes.map((t, i) => ({ key: `p${i}`, officeTheme: t })), { key: 'z' }]);
    expect(themes).toContain(all('z'));
  });

  it('다크 모드는 같은 구도의 밤 그림, 빌리지 바탕은 고르지 않으면 봄 잔디', () => {
    expect(roomArt('hanok', true)).toMatch(/rooms\/room-hanok-night\.webp$/);
    expect(buildingArt('empty', true)).toMatch(/village\/bldg-empty-night\.webp$/);
    expect(groundArt(null)).toMatch(/village\/village-ground\.webp$/);
    expect(groundArt('winter', true)).toMatch(/village\/village-ground-winter-night\.webp$/);
    expect(groundArt('moon')).toMatch(/village\/village-ground\.webp$/);
  });

  it('상태마다 그림 파일이 다르다', () => {
    expect(agentArt(0, 'OVERLOADED')).toMatch(/office\/chars\/agent-1-over\.webp$/);
    expect(agentArt(7, 'IDLE')).toMatch(/agent-8-idle\.webp$/);
  });

  it('이름표는 절반 이상이 같은 첫 마디를 뗀다 — 남는 것이 없으면 그대로', () => {
    const short = shortNames(['echomind-world', 'echomind-web', 'echomind-app']);
    expect(short.get('echomind-world')).toBe('world');
    expect(shortNames(['solo']).get('solo')).toBe('solo');
    expect(shortNames(['moai-works', 'moai-wiki']).get('moai-wiki')).toBe('wiki');
    // 하나가 다른 앞머리여도 많은 쪽은 뗀다
    const mixed = shortNames(['echomind-world', 'echomind-web', 'moai-echoworld-pm']);
    expect(mixed.get('echomind-web')).toBe('web');
    expect(mixed.get('moai-echoworld-pm')).toBe('moai-echoworld-pm');
  });
});
