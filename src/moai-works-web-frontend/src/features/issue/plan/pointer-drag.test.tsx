import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { usePointerDrag } from './pointer-drag';

/**
 * 끌기 부품의 「끈 뒤 click 먹기」 — 놓아서 끝나면 바로 뒤 click 하나만, Esc 로 그만두면 단추를 뗀 뒤의 click 까지(일감 #1042).
 * jsdom 에는 PointerEvent 가 없어 MouseEvent 에 pointerId · pointerType 을 붙여 보낸다.
 */
function pointer(type: string, x: number, init: MouseEventInit = {}) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 10, button: 0, ...init });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  return event;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function Card({ onEnd, onClick }: { onEnd: (cancelled: boolean) => void; onClick: () => void }) {
  const drag = usePointerDrag<string>({ onStart: () => {}, onMove: () => {}, onEnd: (_data, _at, cancelled) => onEnd(cancelled) });
  return (
    <button type="button" {...drag('card')} onClick={onClick}>
      카드
    </button>
  );
}

function setup() {
  const onEnd = vi.fn();
  const onClick = vi.fn();
  render(<Card onEnd={onEnd} onClick={onClick} />);
  const card = screen.getByRole('button', { name: '카드' });
  act(() => {
    card.dispatchEvent(pointer('pointerdown', 10));
    window.dispatchEvent(pointer('pointermove', 40));
  });
  return { card, onEnd, onClick };
}

describe('끌기 뒤의 click', () => {
  it('놓아서 끝나면 바로 뒤 click 하나만 먹고, 그다음 click 은 간다', async () => {
    const { card, onEnd, onClick } = setup();
    act(() => {
      window.dispatchEvent(pointer('pointerup', 40));
      card.click();
    });
    expect(onEnd).toHaveBeenCalledWith(false);
    expect(onClick).not.toHaveBeenCalled();
    await tick();
    card.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Esc 로 그만두고 단추를 떼면 그 click 은 먹는다 — 일감이 열리지 않는다', async () => {
    const { card, onEnd, onClick } = setup();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onEnd).toHaveBeenCalledWith(true);
    await tick(); // 사람이 단추를 떼기까지 시간이 걸린다
    act(() => {
      window.dispatchEvent(pointer('pointerup', 40));
      card.click();
    });
    expect(onClick).not.toHaveBeenCalled();
    await tick();
    card.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
