import NavigateNextRounded from '@mui/icons-material/NavigateNextRounded';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

/** 위치 줄의 한 칸 — to 가 있으면 링크, 없으면 글(예: 「관리」 묶음) */
export interface PathItem {
  label: string;
  to?: string;
  /** 글 · 링크 대신 그릴 것(예: 프로젝트 홈의 프로젝트 고르기, 일감 #1097) — 머리의 마지막 칸이면 h1 안에 */
  node?: ReactNode;
}

/**
 * 위치 줄 「워크스페이스 › … › 지금 화면」 — 화면 머리로 쓰면(heading) 마지막 칸이 그 화면의 h1 이다.
 * 일감 #1077 · #1079 — 사용자: 「워크스페이스명 > 프로젝트명 으로 하고 클릭하면 이동해얒?」 · 「페스 글자 진하게」 · 「왼쪽 메뉴의 상단 타이틀 글자보다 더 크잖아 동일하게 맞춰」 ·
 * 「패스 구조가 관리쪽에는 안맞잖아」. 머리 글씨는 왼쪽 메뉴 맨 위 「moai-works」(Brand — 16px · 700 · -0.02em)와 같다. 작은 줄(heading 아님)은 14px.
 */
export function PathTitle({
  items,
  heading = false,
  current = true,
}: {
  items: PathItem[];
  heading?: boolean;
  /** 마지막 칸이 지금 화면인가(aria-current) — 일감 보기 위의 「워크스페이스 › 프로젝트」는 아니다 */
  current?: boolean;
}) {
  const { t } = useTranslation();
  const last = items.length - 1;
  const text = { color: 'text.primary', fontWeight: 700, display: 'block' } as const;
  return (
    <Breadcrumbs
      aria-label={t('nav.location')}
      separator={<NavigateNextRounded sx={{ fontSize: 18, color: 'text.secondary' }} />}
      sx={{
        fontSize: heading ? 16 : 14,
        // 머리일 때 줄 높이 22px — 본문 위 여백 24 + 11 = 35 로 글자 가운데가 사이드바 「moai-works」(로고 30px 줄의 가운데)와 같은 높이(일감 #1082)
        lineHeight: heading ? '22px' : undefined,
        letterSpacing: heading ? '-0.02em' : undefined,
        minWidth: 0,
        '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' },
        '& .MuiBreadcrumbs-li': { minWidth: 0 },
        // 앞 칸은 줄이고 마지막(지금 화면)을 오래 보인다
        '& .MuiBreadcrumbs-li:not(:last-of-type)': { flexShrink: 1, maxWidth: { xs: 96, sm: 280 } },
        '& .MuiBreadcrumbs-li:last-of-type': { flexShrink: 0, maxWidth: '60%' },
      }}
    >
      {items.map((item, i) => {
        const here = current && i === last;
        const label =
          heading && i === last ? (
            <Box component="h1" sx={{ m: 0, font: 'inherit', overflow: 'hidden', textOverflow: 'ellipsis', display: item.node ? 'flex' : undefined }}>
              {item.node ?? item.label}
            </Box>
          ) : (
            (item.node ?? item.label)
          );
        if (item.node) {
          return (
            <Box key={i} component="span" aria-current={here ? 'page' : undefined} sx={{ ...text, display: 'flex', minWidth: 0 }}>
              {label}
            </Box>
          );
        }
        return item.to ? (
          <Link
            key={i}
            component={RouterLink}
            to={item.to}
            underline="hover"
            noWrap
            aria-current={here ? 'page' : undefined}
            sx={{ ...text, '&:hover': { color: 'primary.main' } }}
          >
            {label}
          </Link>
        ) : (
          <Box
            key={i}
            component="span"
            aria-current={here ? 'page' : undefined}
            sx={{ ...text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {label}
          </Box>
        );
      })}
    </Breadcrumbs>
  );
}
