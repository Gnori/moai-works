"""오피스 그림(Codex image_gen 원본 PNG)을 화면용 webp 로 — 일감 #1058 · #1093.

python3 -I -B docs/design/mockups/office_art.py <PNG 폴더>... → public/office/{rooms,village}/ 와 docs/design/mockups/office-{rooms,village}/ 에 쓴다.
- room-*.png · village-ground*.png: 1536×1024 안으로, webp 82.
- bldg-*.png: 투명 여백을 자르고 560 안으로, webp 86. 밤 그림(-night)은 낮 그림과 같은 자르기 상자(둘을 합친 범위)로 잘라
  다크 모드로 바꿔도 건물 크기 · 자리가 그대로다.
- 고르기 칸의 작은 그림: rooms/thumb-<테마>.webp · village/thumb-<바탕>.webp(360×240, 낮 그림에서).
"""
import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[3]
PUBLIC = ROOT / 'src/moai-works-web-frontend/public/office'
MOCK = ROOT / 'docs/design/mockups'
GROUND_NAMES = {'village-ground': 'meadow', 'village-ground-autumn': 'autumn', 'village-ground-winter': 'winter', 'village-ground-harbor': 'harbor'}


def outputs(kind: str, name: str) -> list[pathlib.Path]:
    return [PUBLIC / kind / name, MOCK / f'office-{kind}' / name]


def save(im: Image.Image, kind: str, name: str, quality: int) -> None:
    for p in outputs(kind, name):
        p.parent.mkdir(parents=True, exist_ok=True)
        im.save(p, 'WEBP', quality=quality, method=6)


def thumb(im: Image.Image, kind: str, name: str) -> None:
    t = im.convert('RGB').copy()
    t.thumbnail((360, 240), Image.Resampling.LANCZOS)
    p = PUBLIC / kind / name
    t.save(p, 'WEBP', quality=78, method=6)


def alpha_clean(im: Image.Image) -> Image.Image:
    im = im.convert('RGBA')
    a = im.getchannel('A').point([0] * 16 + list(range(16, 256)))
    im.putalpha(a)
    return im


def main(folders: list[str]) -> None:
    files = {f.stem: f for d in folders for f in pathlib.Path(d).glob('*.png')}
    for stem, f in sorted(files.items()):
        base = stem.removesuffix('-night')
        if stem.startswith('room-'):
            im = Image.open(f).convert('RGB')
            im.thumbnail((1536, 1024))
            save(im, 'rooms', f'{stem}.webp', 82)
            if stem == base:
                thumb(im, 'rooms', f'thumb-{stem.removeprefix("room-")}.webp')
        elif stem.startswith('village-ground'):
            im = Image.open(f).convert('RGB')
            im.thumbnail((1536, 1024))
            save(im, 'village', f'{stem}.webp', 82)
            if stem == base:
                thumb(im, 'village', f'thumb-{GROUND_NAMES[stem]}.webp')
        elif stem.startswith('bldg-'):
            im = alpha_clean(Image.open(f))
            box = im.getchannel('A').getbbox()
            # 짝(낮 ↔ 밤)이 있으면 두 상자를 합쳐 같게 자른다
            mate = files.get(base if stem != base else f'{stem}-night')
            if mate is None and stem != base:
                day = PUBLIC / 'village' / f'{base}.png'
                mate = day if day.exists() else None
            if mate is not None:
                other = alpha_clean(Image.open(mate)).getchannel('A').getbbox()
                if other:
                    box = (min(box[0], other[0]), min(box[1], other[1]), max(box[2], other[2]), max(box[3], other[3]))
            im = im.crop(box)
            im.thumbnail((560, 560), Image.Resampling.LANCZOS)
            save(im, 'village', f'{stem}.webp', 86)
        else:
            continue
        print(stem, im.size)


if __name__ == '__main__':
    main(sys.argv[1:])
