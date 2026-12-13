import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

import { PathTitle, type PathItem } from './PathTitle';

interface Props {
  /** 큰 제목. 비우면 eyebrow(위치 줄 등)가 머리를 대신한다 — 그 안에 h1 을 둔다(프로젝트 홈, 일감 #1079) */
  title?: string;
  description?: ReactNode;
  /** 제목 위 작은 글씨 (예: 워크스페이스 이름). 글이 아니면(위치 줄 등) 감싸지 않고 그대로 둔다 */
  eyebrow?: ReactNode;
  actions?: ReactNode;
  /** 위치 줄을 머리로 — 「워크스페이스 › … › 화면」, 마지막 칸이 h1. 주면 eyebrow · title 대신 (일감 #1079) */
  path?: PathItem[];
}

/** 모든 화면의 머리 — 제목 · 설명 · 오른쪽 동작 단추. */
export function PageHeader({ title, description, eyebrow, actions, path }: Props) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={2}
      // 위치 줄 머리는 위에 맞춘다 — 아래에 맞추면 설명이 없을 때 위치 줄이 오른쪽 단추 높이만큼 내려간다(일감 #1082). 큰 제목 머리는 단추를 제목 아래에 맞춘다
      sx={{ alignItems: { xs: 'flex-start', sm: path ? 'flex-start' : 'flex-end' }, justifyContent: 'space-between', mb: 3 }}
    >
      {/* 좁은 화면(세로로 쌓을 때)에도 너비를 넘지 않게 — 위치 줄이 길면 앞 칸부터 줄인다 */}
      <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
        {path && <PathTitle items={path} heading />}
        {typeof eyebrow === 'string' ? (
          <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
            {eyebrow}
          </Typography>
        ) : (
          eyebrow && <Box sx={{ mb: 0.5 }}>{eyebrow}</Box>
        )}
        {title && (
          <Typography variant="h4" component="h1" sx={{ textWrap: 'balance' }}>
            {title}
          </Typography>
        )}
        {description && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: path ? 0.5 : 0.75, maxWidth: 680 }}>
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          {actions}
        </Stack>
      )}
    </Stack>
  );
}
