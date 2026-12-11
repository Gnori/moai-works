import { alpha, type Theme } from '@mui/material/styles';

/**
 * WBS · 칸반이 sx 밖(SVG · 그라디언트 · 그림자)에서 쓰는 색 — 이 앱은 CSS 변수 테마라 theme.palette 는 늘 밝은 쪽 값이다.
 * 다크에서도 맞게 theme.vars 가 있으면 CSS 변수로 준다(MarkdownView 와 같은 방법). SVG 에는 속성 대신 style 로 넣는다(속성은 var() 를 읽지 않는다)
 */
export function planPalette(theme: Theme) {
  return (theme.vars ?? theme).palette;
}

export function tint(theme: Theme, color: 'primary' | 'info' | 'success' | 'warning' | 'error', opacity: number): string {
  return theme.vars ? `rgba(${theme.vars.palette[color].mainChannel} / ${opacity})` : alpha(theme.palette[color].main, opacity);
}

export function textTint(theme: Theme, opacity: number): string {
  return theme.vars ? `rgba(${theme.vars.palette.text.secondaryChannel} / ${opacity})` : alpha(theme.palette.text.secondary, opacity);
}
