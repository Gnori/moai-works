import Tooltip, { type TooltipProps } from '@mui/material/Tooltip';
import type { ReactElement } from 'react';

/**
 * 마우스를 올리면 곧(0.1초) 뜨는 앱 툴팁 — 줄인 글의 전체 · 짧은 도움말에 쓴다. HTML `title` 속성은 쓰지 않는다:
 * 브라우저가 1초 남짓 기다렸다 띄우고 다크 · 글꼴도 앱과 다르다(2026-12-12, 일감 #1041).
 *
 * 글을 비우면 띄우지 않는다. 그래도 Tooltip 은 늘 그린다 — 끄는 중에 비웠다 채워도 아래 요소가 다시 만들어지지 않게(포인터 잡기가 풀리지 않게).
 * `describeChild` 라 요소의 이름(aria-label · 글)은 그대로 두고 툴팁 글은 설명으로 읽힌다. 손가락은 길게 누르면 뜬다(MUI 기본).
 */
export function HoverTip({
  title,
  placement,
  followCursor = false,
  children,
}: {
  title: string | null | undefined;
  placement?: TooltipProps['placement'];
  /** 긴 선 · 큰 영역 — 툴팁이 요소 가운데가 아니라 마우스 곁에 뜬다 */
  followCursor?: boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip title={title ?? ''} placement={placement} followCursor={followCursor} describeChild>
      {children}
    </Tooltip>
  );
}
