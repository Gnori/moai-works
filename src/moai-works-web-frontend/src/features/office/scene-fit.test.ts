import { describe, expect, it } from 'vitest';

import { fitStage } from './scene';

describe('오피스 장면 크기 — 본문의 남은 자리를 채운다 (일감 #1079)', () => {
  it('가로:세로가 1.25 ~ 2 사이면 남은 자리 그대로', () => {
    expect(fitStage(1120, 814)).toEqual({ width: 1120, height: 814 });
    expect(fitStage(960, 522)).toEqual({ width: 960, height: 522 });
  });

  it('더 넓으면 2:1 로 가운데 두고, 더 높으면 1.25:1 로 높이를 줄인다', () => {
    expect(fitStage(1600, 500)).toEqual({ width: 1000, height: 500 });
    expect(fitStage(700, 1000)).toEqual({ width: 700, height: 560 });
  });

  it('높이는 373px 아래로 줄이지 않는다', () => {
    expect(fitStage(700, 200)).toEqual({ width: 700, height: 373 });
  });
});
