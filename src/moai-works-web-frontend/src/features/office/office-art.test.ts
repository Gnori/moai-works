import { describe, expect, it } from 'vitest';

import { agentArt, assign, CAST_SIZE, nameHash, shortNames, themeOf, themes } from './office-art';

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
