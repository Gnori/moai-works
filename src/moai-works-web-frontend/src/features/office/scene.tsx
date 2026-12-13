import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { alpha, type SxProps, type Theme } from '@mui/material/styles';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { HoverTip } from '@/shared/ui/HoverTip';
import { layout, officeScene } from '@/theme/tokens';

/**
 * 장면 부품 (일감 #1058) — 빌리지 · 팀 사무실이 함께 쓴다. 그림이 주인공이고 숫자는 유리 패널(HUD)에 얹는다.
 * 그림 위 자리는 모두 % 라 장면(3:2)의 크기가 바뀌어도 책상 · 길 위에 그대로 있다.
 * 좁은 화면(< 600px)에서는 장면을 높이 66vh 로 두고 옆으로 밀어 둘러본다(줄이면 캐릭터가 너무 작아진다).
 */

/**
 * 종이(paper) 색을 비치게 — 테마가 CSS 변수라 밝기를 바꾸면 따라 바뀐다(palette.mode 로 고르지 않는다)
 */
export function paper(theme: Theme, opacity: number): string {
  return theme.vars ? `rgba(${theme.vars.palette.background.paperChannel} / ${opacity})` : alpha(theme.palette.background.paper, opacity);
}

/** 유리 패널 — 밝은 · 어두운 테마 모두 그림이 비친다 */
export const glass = (theme: Theme) => ({
  bgcolor: paper(theme, 0.8),
  backdropFilter: 'blur(14px) saturate(1.3)',
  border: '1px solid',
  borderColor: alpha(officeScene.onColor, 0.7),
  ...theme.applyStyles('dark', { bgcolor: paper(theme, 0.74), borderColor: alpha(officeScene.onColor, 0.12) }),
  borderRadius: '16px',
  boxShadow: '0 8px 24px rgba(18,23,34,.14)',
  color: 'text.primary',
});

/**
 * 장면 틀 — 땅(블록) 여럿을 넓은 화면에서는 아래로, 좁은 화면에서는 옆으로 잇는다. overlay 는 밀어도 그 자리(HUD).
 *
 * 넓은 화면에서 블록이 하나면 장면이 본문의 남은 자리를 꽉 채운다 — 장면 위의 높이(머리 · 탭)와 본문 너비를 재어, 아래는 본문 아래 여백(layout.pageBottom)만,
 * 옆은 본문 옆 여백만 남긴다(2026-12-13 일감 #1079 — 사용자 「하단 여백은 지금 엄청 넓은듯」 · 「하단 여백 지금도 높다 상단과 동일하게 맞추고 좌우 야백도」).
 * 그림 속 자리(캐릭터 · 건물)는 블록의 % 라 블록을 3:2 에서 늘려도 되고, 바탕 그림은 cover 로 잘라 채운다. 너무 늘면 어색하므로 가로:세로 1.25 ~ 2 사이에서만 늘리고,
 * 그보다 넓은 창은 가운데 두고(옆이 빈다), 높은 창은 높이를 줄인다(아래가 빈다). 높이는 373px(가로 560 의 3:2) 아래로 줄이지 않는다.
 */
export function World({
  blocks,
  overlay,
  fullscreen = false,
}: {
  blocks: ReactNode[];
  overlay?: ReactNode;
  /** 전체 화면 — 장면을 창 전체로(겹). 블록은 창 높이에 맞추고 넘치면 장면 안에서 민다 */
  fullscreen?: boolean;
}) {
  const { t } = useTranslation('office');
  const single = blocks.length <= 1;
  const ref = useRef<HTMLDivElement>(null);
  // 장면 위 높이(문서 맨 위부터) · 쓸 수 있는 너비 · 창 높이 — 머리 글이 늘거나 창 크기가 바뀌면 다시 잰다. 같은 값이면 다시 그리지 않아 돌지 않는다
  const [box, setBox] = useState({ top: 240, width: 0, viewport: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (el) {
        const next = {
          top: Math.round(el.getBoundingClientRect().top + window.scrollY),
          width: Math.round(el.parentElement?.clientWidth ?? 0),
          viewport: window.innerHeight,
        };
        setBox((prev) => (prev.top === next.top && prev.width === next.width && prev.viewport === next.viewport ? prev : next));
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  // 넓은 화면 · 블록 하나 · 전체 화면 아님 — 남은 자리에 맞춘 너비 · 높이(px). 재기 전(너비 0)에는 3:2 로 그린다
  const fit = single && !fullscreen && box.width > 0 && box.viewport > 0 ? fitStage(box.width, box.viewport - box.top - layout.pageBottom) : null;
  return (
    <Box
      ref={ref}
      sx={[
        {
          position: 'relative',
          width: '100%',
          mx: 'auto',
          maxWidth: { sm: fit ? `${fit.width}px` : 'none' },
          borderRadius: { xs: '16px', sm: '22px' },
          overflow: 'hidden',
          boxShadow: `0 18px 44px ${officeScene.shadow}`,
          bgcolor: officeScene.grass,
          height: { xs: '66vh', sm: fit ? `${fit.height}px` : 'auto' },
        },
        fullscreen && {
          position: 'fixed',
          inset: 0,
          zIndex: (theme) => theme.zIndex.appBar + 2,
          // 반응형 값(@media)이 위에 있으므로 같은 꼴로 덮는다
          maxWidth: { xs: 'none', sm: 'none' },
          height: { xs: '100dvh', sm: '100dvh' },
          borderRadius: { xs: 0, sm: 0 },
          boxShadow: 'none',
        },
      ]}
    >
      <Box
        sx={[
          {
            display: 'flex',
            flexDirection: { xs: 'row', sm: 'column' },
            height: { xs: '100%', sm: fit ? '100%' : 'auto' },
            overflowX: { xs: 'auto', sm: 'visible' },
            scrollbarWidth: 'none',
          },
          fullscreen && {
            height: { xs: '100%', sm: '100%' },
            overflowY: { sm: 'auto' },
            alignItems: { sm: 'center' },
            justifyContent: { sm: single ? 'center' : 'flex-start' },
          },
        ]}
      >
        {blocks.map((block, i) => (
          <Box
            // 블록은 순서로만 다르다
            key={i}
            sx={{
              position: 'relative',
              flex: 'none',
              aspectRatio: { xs: '3 / 2', sm: fit ? 'auto' : '3 / 2' },
              width: { xs: 'auto', sm: fullscreen ? 'min(100%, 150dvh)' : '100%' },
              height: { xs: '100%', sm: fit ? '100%' : 'auto' },
            }}
          >
            {block}
          </Box>
        ))}
      </Box>
      <Box
        sx={[
          glass,
          {
            display: { xs: 'block', sm: 'none' },
            position: 'absolute',
            right: 10,
            bottom: 56,
            zIndex: 21,
            fontSize: 11,
            fontWeight: 700,
            px: 1.25,
            py: 0.5,
            borderRadius: 999,
          },
        ]}
      >
        {t('village.swipe')}
      </Box>
      {overlay}
    </Box>
  );
}

/** 남은 자리(너비 · 높이)에 맞춘 장면 크기 — 가로:세로 1.25 ~ 2 사이로만 늘린다(World 설명) */
export function fitStage(width: number, height: number): { width: number; height: number } {
  const h = Math.max(373, height);
  if (width / h > 2) {
    return { width: Math.round(h * 2), height: h };
  }
  if (width / h < 1.25) {
    return { width, height: Math.round(width / 1.25) };
  }
  return { width, height: h };
}

/** 블록의 바탕 그림 — 그림이 없거나 늦으면 바탕색. 다크 모드에서는 저녁 장면(indoor = 팀 사무실, 조명 켠 방) */
export function Ground({ src, color, indoor = false }: { src: string; color: string; indoor?: boolean }) {
  const night = officeScene.night;
  return (
    <>
      <Box
        component="img"
        src={src}
        alt=""
        draggable={false}
        sx={(theme) => ({
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          bgcolor: color,
          userSelect: 'none',
          ...theme.applyStyles('dark', { filter: indoor ? night.room : night.ground }),
        })}
      />
      {/* 다크 모드의 저녁빛 — 바탕 바로 위(사람 · 건물 · HUD 는 그 위라 덮이지 않는다) */}
      <Box
        aria-hidden
        sx={(theme) => ({
          display: 'none',
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          ...theme.applyStyles('dark', { display: 'block', background: indoor ? night.roomTint : night.tint }),
        })}
      />
    </>
  );
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** 장면 모서리의 HUD 자리. 좁은 화면에서 tr 은 아래로 내려 왼쪽부터 늘어선다, bl · br 은 숨긴다(목록 · 리포트가 대신) */
export function Hud({ corner, children, sx }: { corner: Corner; children: ReactNode; sx?: SxProps<Theme> }) {
  const place: Record<Corner, SxProps<Theme>> = {
    tl: { left: { xs: 10, sm: 18 }, top: { xs: 10, sm: 18 } },
    tr: {
      right: { xs: 10, sm: 18 },
      left: { xs: 10, sm: 'auto' },
      top: { xs: 'auto', sm: 18 },
      bottom: { xs: 10, sm: 'auto' },
      flexWrap: 'wrap',
      justifyContent: { xs: 'flex-start', sm: 'flex-end' },
    },
    bl: { left: 18, bottom: 16, display: { xs: 'none', sm: 'flex' } },
    br: { right: 18, bottom: 16, display: { xs: 'none', sm: 'flex' } },
  };
  return (
    <Box
      sx={[
        {
          position: 'absolute',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.75, sm: 1 },
        },
        place[corner],
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  );
}

/** HUD 숫자 칩 — 누르면 그 목록 · 패널 */
export function HudChip({
  label,
  value,
  color,
  onClick,
  to,
  wideOnly = false,
}: {
  label: string;
  value: ReactNode;
  color?: string;
  onClick?: () => void;
  to?: string;
  /** 휴대폰에서는 숨긴다 — 아래 칩이 두 줄로 넘쳐 「밀어서 둘러보기」를 가리지 않게 */
  wideOnly?: boolean;
}) {
  const content = (
    <>
      {label}
      <Box component="b" sx={{ fontSize: { xs: 13, sm: 15 }, color: color ?? 'text.primary' }}>
        {value}
      </Box>
    </>
  );
  const sx: SxProps<Theme> = [
    glass,
    {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 0.75,
      px: { xs: 1.1, sm: 1.5 },
      py: { xs: 0.75, sm: 1 },
      fontSize: { xs: 11, sm: 12.5 },
      fontWeight: 700,
      color: 'text.secondary',
      whiteSpace: 'nowrap',
      textDecoration: 'none',
      '&:hover': { transform: 'translateY(-1px)' },
      transition: 'transform .15s',
    },
    wideOnly && { display: { xs: 'none', sm: 'inline-flex' } },
  ] as const;
  if (to) {
    return (
      <ButtonBase component={RouterLink} to={to} sx={sx}>
        {content}
      </ButtonBase>
    );
  }
  return (
    <ButtonBase onClick={onClick} disabled={!onClick} sx={sx}>
      {content}
    </ButtonBase>
  );
}

/** 상태 점 */
export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <Box
      component="i"
      sx={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        bgcolor: color,
        flex: 'none',
      }}
    />
  );
}

/**
 * 장면 위 인물 하나 — 그림 + 이름표. 자리(left · bottom · width)는 블록의 %.
 *
 * @param hot 쏠림 — 이름표가 빨갛다
 */
export function Sprite({
  src,
  left,
  bottom,
  width,
  label,
  dot,
  count,
  hot,
  badge,
  tip,
  onClick,
}: {
  src: string;
  left: number;
  bottom: number;
  width: number;
  label: string;
  dot: string;
  count?: number;
  hot?: boolean;
  badge?: string;
  tip: string;
  onClick: () => void;
}) {
  return (
    <HoverTip title={tip} placement="top">
      <ButtonBase
        onClick={onClick}
        aria-label={tip}
        sx={{
          position: 'absolute',
          left: `${left}%`,
          bottom: `${bottom}%`,
          width: `${width}%`,
          display: 'block',
          transformOrigin: '50% 100%',
          transition: 'transform .15s',
          borderRadius: 2,
          '&:hover, &.Mui-focusVisible': {
            transform: 'scale(1.05)',
            zIndex: 5,
          },
        }}
      >
        <Box
          component="img"
          src={src}
          alt=""
          draggable={false}
          sx={(theme) => ({
            width: '100%',
            display: 'block',
            filter: 'drop-shadow(0 6px 6px rgba(0,0,0,.18))',
            ...theme.applyStyles('dark', { filter: `${officeScene.night.sprite} drop-shadow(0 6px 6px rgba(0,0,0,.35))` }),
          })}
        />
        <Box
          component="span"
          sx={(theme) => ({
            position: 'absolute',
            left: '50%',
            bottom: -2,
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            maxWidth: '112%',
            whiteSpace: 'nowrap',
            bgcolor: hot ? officeScene.mood.OVERLOADED : paper(theme, 0.92),
            color: hot ? officeScene.onColor : 'text.primary',
            fontSize: { xs: 9, sm: 11.5 },
            fontWeight: 700,
            borderRadius: 999,
            px: { xs: 0.75, sm: 1.1 },
            py: { xs: 0.1, sm: 0.4 },
            boxShadow: '0 2px 8px rgba(0,0,0,.14)',
          })}
        >
          <Dot color={hot ? officeScene.onColor : dot} size={7} />
          {badge && (
            <Box
              component="em"
              sx={{
                fontStyle: 'normal',
                fontSize: 10,
                bgcolor: 'text.primary',
                color: 'background.paper',
                borderRadius: 1,
                px: 0.5,
              }}
            >
              {badge}
            </Box>
          )}
          <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {label}
          </Box>
          {count ? (
            <Box
              component="b"
              sx={{
                display: { xs: 'none', sm: 'inline' },
                bgcolor: hot ? 'rgba(255,255,255,.25)' : 'action.hover',
                borderRadius: 999,
                px: 0.75,
                fontSize: 11,
              }}
            >
              {count}
            </Box>
          ) : null}
        </Box>
      </ButtonBase>
    </HoverTip>
  );
}

/** 둥근 얼굴(아바타) 그림 */
export function Face({ src, size = 32, ring }: { src: string; size?: number; ring?: string }) {
  return (
    <Box
      component="img"
      src={src}
      alt=""
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        objectFit: 'cover',
        bgcolor: 'action.hover',
        flex: 'none',
        boxShadow: ring ? `0 0 0 2px ${ring}` : undefined,
      }}
    />
  );
}
