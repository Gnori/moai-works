import Tooltip, { type TooltipProps } from '@mui/material/Tooltip';
import type { ReactElement, ReactNode } from 'react';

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
  card = false,
  children,
}: {
  /** 글 · 짧은 표(예: 팀 리포트 칸의 상태별 수) */
  title: ReactNode;
  placement?: TooltipProps['placement'];
  /** 긴 선 · 큰 영역 — 툴팁이 요소 가운데가 아니라 마우스 곁에 뜬다 */
  followCursor?: boolean;
  /** 짧은 표를 담는 툴팁 — 반투명 회색 대신 불투명한 종이 바탕 · 테두리 · 그림자(뒤 글자가 비치지 않게, 일감 #1132) */
  card?: boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip
      title={title ?? ''}
      placement={placement}
      followCursor={followCursor}
      describeChild
      slotProps={
        card
          ? {
              tooltip: {
                sx: { bgcolor: 'background.paper', color: 'text.primary', border: 1, borderColor: 'divider', boxShadow: 6, p: 1.25, maxWidth: 320 },
              },
              arrow: { sx: { color: 'background.paper', '&::before': { border: 1, borderColor: 'divider' } } },
            }
          : undefined
      }
    >
      {children}
    </Tooltip>
  );
}
