"""Codex image_gen 으로 그린 캐릭터 시트(3열 × 2줄)를 칸마다 잘라 office-chars/*.webp 로 — 일감 #1058 (2026-12-13).

python3 -I -B docs/design/mockups/cut_chars.py <시트 폴더>
  agent-1.png … agent-8.png : 칸 차례 = 일하는 중 · 쏠림 · 막힘 · 대기 · 쉬는 중 · 얼굴(아바타)
  managers.png              : 윗줄 관리자 A, 아랫줄 관리자 B — 칸 차례 = 보통 · 바쁨 · 얼굴
장면 칸은 그대로 잘라(모든 상태가 같은 크기로 보이게) 320px, 얼굴은 그림 둘레로 다듬어 정사각형 160px.
희미한 알파 잡티(16 미만)는 지운다.
"""
import pathlib
import sys

from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent / 'office-chars'
AGENT_CELLS = ['work', 'over', 'blocked', 'wait', 'idle', 'avatar']
MANAGER_CELLS = ['normal', 'busy', 'avatar']


def clean(im: Image.Image) -> Image.Image:
    a = im.getchannel('A').point([0] * 16 + list(range(16, 256)))
    im.putalpha(a)
    return im


def cells(sheet: Image.Image):
    w, h = sheet.size
    cw, ch = w // 3, h // 2
    for r in range(2):
        for c in range(3):
            yield sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))


def save_scene(cell: Image.Image, name: str) -> None:
    cell.resize((320, 320), Image.Resampling.LANCZOS).save(OUT / f'{name}.webp', 'WEBP', quality=86, method=6)


def save_avatar(cell: Image.Image, name: str) -> None:
    box = cell.getchannel('A').getbbox() or (0, 0, *cell.size)
    x0, y0, x1, y1 = box
    side = max(x1 - x0, y1 - y0) + 16
    cx = (x0 + x1) // 2
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.alpha_composite(cell.crop(box), (side // 2 - (cx - x0), side - (y1 - y0) - 4))
    sq.resize((160, 160), Image.Resampling.LANCZOS).save(OUT / f'{name}.webp', 'WEBP', quality=88, method=6)


def main(src: pathlib.Path) -> None:
    OUT.mkdir(exist_ok=True)
    for k in range(1, 9):
        f = src / f'agent-{k}.png'
        if not f.exists():
            print('없음', f.name)
            continue
        for mood, cell in zip(AGENT_CELLS, cells(clean(Image.open(f).convert('RGBA')))):
            (save_avatar if mood == 'avatar' else save_scene)(cell, f'agent-{k}-{mood}')
    f = src / 'managers.png'
    if f.exists():
        for i, cell in enumerate(cells(clean(Image.open(f).convert('RGBA')))):
            who, kind = 'ab'[i // 3], MANAGER_CELLS[i % 3]
            (save_avatar if kind == 'avatar' else save_scene)(cell, f'manager-{who}-{kind}')
    else:
        print('없음', f.name)
    print(sorted(p.name for p in OUT.iterdir()))


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]))
