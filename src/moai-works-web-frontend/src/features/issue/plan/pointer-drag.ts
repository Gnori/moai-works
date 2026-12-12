import { useCallback, useEffect, useRef, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

/**
 * 끌기 — WBS 막대 · 줄 · 연결 점과 칸반 카드가 함께 쓴다(2026-12-11, 일감 #1019 · #1020). 끌기 라이브러리를 들이지 않고 포인터 이벤트로 한다.
 * - 마우스 · 펜: 누른 채 4px 넘게 움직이면 시작한다(그냥 누르면 눌림 — 링크가 그대로 열린다).
 * - 손가락: 350ms 길게 누르면 시작한다. 그 전에 움직이면 화면을 미는 것으로 보고 끌지 않는다. 끄는 동안은 화면이 밀리지 않게 touchmove 를 막는다.
 * - Esc 를 누르면 그만둔다(onEnd 의 cancelled).
 * 끈 뒤의 click 은 한 번 먹는다 — 카드를 끌어 놓았는데 그 카드가 열리지 않게. 브라우저의 기본 끌기(링크 · 그림)는 막는다.
 */
export interface DragHandlers<T> {
  onStart: (data: T, at: DragPoint) => void;
  onMove: (data: T, at: DragPoint) => void;
  onEnd: (data: T, at: DragPoint, cancelled: boolean) => void;
}

export interface DragPoint {
  x: number;
  y: number;
  /** 누른 곳에서 움직인 거리 */
  dx: number;
  dy: number;
}

const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 350;

export function usePointerDrag<T>(handlers: DragHandlers<T>) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  return useCallback((data: T) => ({
    // 링크(칸반 카드) · 그림은 브라우저의 기본 끌기가 포인터 이벤트를 가로챈다(pointercancel) — 막는다
    draggable: false,
    onDragStart: (event: ReactDragEvent) => event.preventDefault(),
    onPointerDown: (event: ReactPointerEvent) => {
      if (event.button !== 0 || cleanup.current) {
        return;
      }
      const touch = event.pointerType === 'touch';
      const id = event.pointerId;
      const x0 = event.clientX;
      const y0 = event.clientY;
      let active = false;
      let last: DragPoint = { x: x0, y: y0, dx: 0, dy: 0 };
      const point = (e: PointerEvent | { clientX: number; clientY: number }): DragPoint => ({
        x: e.clientX,
        y: e.clientY,
        dx: e.clientX - x0,
        dy: e.clientY - y0,
      });
      const start = () => {
        active = true;
        document.body.style.userSelect = 'none';
        latest.current.onStart(data, last);
      };
      const timer = touch ? window.setTimeout(start, LONG_PRESS_MS) : undefined;
      const move = (e: PointerEvent) => {
        if (e.pointerId !== id) {
          return;
        }
        last = point(e);
        if (!active) {
          const far = Math.hypot(last.dx, last.dy) > (touch ? TOUCH_SLOP : MOUSE_SLOP);
          if (far && touch) {
            finish(false, true);   // 길게 누르기 전에 움직였다 — 화면을 미는 것
          } else if (far) {
            start();
          }
          return;
        }
        latest.current.onMove(data, last);
      };
      const blockScroll = (e: TouchEvent) => {
        if (active) {
          e.preventDefault();
        }
      };
      const swallowClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId === id) {
          last = point(e);
          finish(true, false);
        }
      };
      const cancel = (e: PointerEvent) => {
        if (e.pointerId === id) {
          finish(true, true);
        }
      };
      // 단추를 누른 채 끝났나(Esc) — 놓아서 · 브라우저가 거둬서 끝났으면 아니다
      let pressed = false;
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          pressed = true;
          finish(true, true);
        }
      };
      function finish(report: boolean, cancelled: boolean) {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key);
        window.removeEventListener('touchmove', blockScroll);
        cleanup.current = null;
        if (active) {
          document.body.style.userSelect = '';
          // 놓은 바로 뒤의 click 하나만 먹는다. Esc 로 그만두면 단추는 아직 눌려 있다 — 뗄 때까지 기다렸다 거둔다(일감 #1042)
          window.addEventListener('click', swallowClick, { capture: true, once: true });
          const release = () => window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0);
          if (pressed) {
            window.addEventListener('pointerup', release, { once: true });
          } else {
            release();
          }
          if (report) {
            latest.current.onEnd(data, last, cancelled);
          }
        }
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key);
      window.addEventListener('touchmove', blockScroll, { passive: false });
      cleanup.current = () => finish(false, true);
    },
  }), []);
}

/** 화면의 한 점 아래에서 data-* 속성을 가진 가장 가까운 요소의 값 — 끄는 중에 무엇 위에 있는지 */
export function valueAt(x: number, y: number, attribute: string): string | null {
  const element = document.elementFromPoint(x, y);
  const hit = element?.closest(`[${attribute}]`);
  return hit?.getAttribute(attribute) ?? null;
}

/**
 * 끄는 동안 가로로 미는 상자의 가장자리(64px)에 가면 그쪽으로 저절로 민다 — 칸반 열이 화면 밖에 있어도 놓을 수 있게(일감 #1020).
 * x 는 끄는 손가락 · 마우스의 화면 x, 끌지 않으면 null. 가만히 있어도 밀리도록 프레임마다 본다
 */
export function useEdgeScroll(ref: RefObject<HTMLElement | null>, x: number | null) {
  const latest = useRef(x);
  useEffect(() => {
    latest.current = x;
  });
  const active = x !== null;
  useEffect(() => {
    if (!active) {
      return;
    }
    let frame = 0;
    const tick = () => {
      const el = ref.current;
      const px = latest.current;
      if (el && px !== null) {
        const rect = el.getBoundingClientRect();
        const zone = Math.min(64, rect.width / 4);
        const push = px < rect.left + zone ? (px - rect.left - zone) / zone : px > rect.right - zone ? (px - rect.right + zone) / zone : 0;
        if (push !== 0) {
          el.scrollLeft += Math.round(Math.max(-1.5, Math.min(1.5, push)) * 16);
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [active, ref]);
}
