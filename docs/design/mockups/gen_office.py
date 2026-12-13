"""프로젝트 사무실 목업 HTML 을 만든다 — 일감 #1058 (2026-12-13).

python3 -I docs/design/mockups/gen_office.py → 같은 폴더에 office.html · office-agent.html.
숫자 · 세션 이름은 moai-echoworld 의 2026-12-13 모양을 본떴다(확인 대기 · 사람 이름은 보이려고 지어냈다).
에이전트는 사람 모습의 캐릭터로 그린다(2026-12-13 사용자: 「에이전트 들은 사람회된 케릭터로 보여야 한다」) —
헤드셋을 쓴 캐릭터가 에이전트, 넥타이 · 이름표를 단 캐릭터가 사람(관리자)이다.
"""
import hashlib
import html
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen import CSS_BASE, SIDEBAR  # noqa: E402

OUT = pathlib.Path(__file__).resolve().parent

# ── 보기 데이터 ──────────────────────────────────────────────────────────
# (이름, 역할, 주인, 열린 상태별, 담당 모듈(열린 일감 수), 7일 완료, 7일 시간, 기한 넘김, 마지막 활동, 지금 하는 일감)
AGENTS = [
    ('echomind-world', '개발', '김민준', {'NEW': 44, 'IN_PROGRESS': 2, 'TESTING': 6, 'ON_HOLD': 6},
     [('world-server', 40), ('world-3d', 27), ('world-data', 22), ('assets', 12), ('world-tool', 7), ('docs', 3), ('sns', 1), ('api', 1)],
     90, 95.3, 4, '3분 전', (2231, '월드 서버 존 경계 동기화')),
    ('echomind-backend-and-app', '개발', '김민준', {'ON_HOLD': 20},
     [('api', 16), ('web', 5), ('mobile-app', 4)], 98, 19.6, 0, '2일 전', None),
    ('echomind-world-3d-assets-dev', '개발', '김민준', {'IN_PROGRESS': 1, 'TESTING': 1, 'CONFIRMED': 1, 'ON_HOLD': 3},
     [('assets', 6), ('world-3d', 2), ('world-data', 1)], 64, 70.7, 1, '25분 전', (2207, '나무 · 바위 LOD 묶음')),
    ('echomind-world-3d-front', '개발', '김민준', {'IN_PROGRESS': 1},
     [('world-3d', 1)], 71, 74.6, 0, '8분 전', (2240, '카메라 충돌 보정')),
    ('echomind-world-3d-character-codex', '개발', '이서연', {'IN_PROGRESS': 1, 'TESTING': 1},
     [('world-3d', 1), ('world-server', 1)], 3, 8.5, 0, '1시간 전', (2219, '캐릭터 표정 블렌드')),
    ('moai-echoworld-pm', 'PM', '김민준', {'IN_PROGRESS': 1},
     [('docs', 1)], 17, 5.7, 0, '12분 전', (2190, '정기 점검 — 세션별 진행')),
    ('echomind-world-vr', '개발', '김민준', {'NEW': 2},
     [('world-vr', 2)], 0, 0.0, 0, '5일 전', None),
    ('echomind-world-3d-character', '개발', '김민준', {},
     [], 8, 8.0, 0, '4일 전', None),
]
MODULES = ['world-server', 'world-3d', 'world-data', 'assets', 'api', 'world-tool', 'web', 'mobile-app', 'docs', 'world-vr', 'sns']
IDLE_MODULES = 7  # 열린 일감이 없는 모듈(접어 둔다)
HUMANS = [  # (이름, 역할, 관리 일감, 담당 일감, 요구사항 확인 대기, 결과 확인 대기, 가장 오래 기다림, 주인인 에이전트 수)
    ('김민준', '프로젝트 관리자 · 워크스페이스 소유자', 90, 62, 1, 2, '2일', 7),
    ('이서연', '프로젝트 큐레이터', 0, 3, 0, 0, '', 1),
]
ST_ORDER = ['NEW', 'IN_PROGRESS', 'TESTING', 'REVIEW', 'CONFIRMED', 'ON_HOLD']
ST_NAME = {'NEW': '등록', 'IN_PROGRESS': '진행', 'TESTING': '테스트', 'REVIEW': '확인요청', 'CONFIRMED': '확인완료', 'ON_HOLD': '보류'}
ST_FILL = {'NEW': 'var(--n300)', 'IN_PROGRESS': 'var(--pri)', 'TESTING': 'var(--info)', 'REVIEW': '#7C3AED', 'CONFIRMED': 'var(--ok)',
           'ON_HOLD': 'repeating-linear-gradient(45deg,var(--n400) 0 4px,var(--n200) 4px 8px)'}

TOTAL_OPEN = sum(sum(a[3].values()) for a in AGENTS)
AVG = TOTAL_OPEN / len(AGENTS)


def open_of(a) -> int:
    return sum(a[3].values())


def mood_of(a) -> str:
    """상태 불 — 쏠림(평균의 2배 이상이거나 몫 50% 이상) · 일하는 중 · 막힘(열린 일감이 모두 보류 · 확인 대기) · 대기(할 일은 있는데 손대지 않음) · 쉬는 중"""
    n = open_of(a)
    s = a[3]
    if n and (n >= AVG * 2 or n / TOTAL_OPEN >= 0.5):
        return 'over'
    if s.get('IN_PROGRESS') or s.get('TESTING'):
        return 'work'
    if n and all(k in ('ON_HOLD', 'REVIEW', 'REQUIREMENT_REVIEW') for k in s):
        return 'blocked'
    if n:
        return 'wait'
    return 'idle'


MOOD = {'over': ('쏠림', 'var(--err)', 'var(--err-l)'), 'work': ('일하는 중', 'var(--ok)', 'var(--ok-l)'),
        'blocked': ('막힘 — 사람을 기다림', 'var(--warn)', 'var(--warn-l)'), 'wait': ('대기 — 손대지 않음', 'var(--n600)', 'var(--n100)'),
        'idle': ('쉬는 중', 'var(--n500)', 'var(--n100)')}

# ── 캐릭터(SVG) ──────────────────────────────────────────────────────────
SKIN = ['#F6D7BF', '#EEC2A0', '#D9A27B', '#B97E58', '#8D5A3B', '#F3CFB3']
HAIR = ['#2B2118', '#4A3324', '#7A4B2A', '#C2873E', '#1F2A44', '#6B2E3E', '#3B3B3B']
SHIRT = ['#2B4FB6', '#0F6F66', '#A8480C', '#7C3AED', '#C42B2B', '#3B4559', '#1D7FA6', '#B45309']


def pick(name: str, arr: list, salt: str):
    h = int(hashlib.sha1((salt + name).encode()).hexdigest(), 16)
    return arr[h % len(arr)]


def hair_path(style: int, color: str) -> str:
    if style == 0:  # 짧은 머리
        return f'<path d="M50 44 Q50 22 70 21 Q90 22 90 44 Q86 32 70 31 Q56 31 50 44Z" fill="{color}"/>'
    if style == 1:  # 단발
        return f'<path d="M48 52 Q46 21 70 20 Q94 21 92 52 L88 52 Q88 33 70 31 Q53 33 52 52Z" fill="{color}"/>'
    if style == 2:  # 삐죽
        return f'<path d="M49 42 L52 24 L58 30 L63 19 L69 28 L75 18 L80 28 L86 22 L88 32 L91 42 Q84 32 70 32 Q56 32 49 42Z" fill="{color}"/>'
    if style == 3:  # 올림머리
        return f'<circle cx="70" cy="17" r="7" fill="{color}"/><path d="M50 44 Q50 22 70 22 Q90 22 90 44 Q85 31 70 31 Q55 31 50 44Z" fill="{color}"/>'
    return f'<path d="M49 46 Q47 22 70 21 Q93 22 91 46 Q80 27 62 33 Q55 36 49 46Z" fill="{color}"/>'  # 옆 가르마


def face(mood: str) -> str:
    """표정 — 눈 · 눈썹 · 입. 일할 때는 모니터(오른쪽)를 본다"""
    if mood == 'over':
        return ('<path d="M59 45 l6 4 l-6 4 M81 45 l-6 4 l6 4" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>'
                '<path d="M62 60 q4 -3 8 0 q4 3 8 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>'
                '<path d="M95 34 q4 7 0 10 q-4 -3 0 -10Z" fill="#5AB0F0"/>')
    if mood == 'idle':
        return ('<path d="M58 49 q4 -4 8 0 M74 49 q4 -4 8 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>'
                '<path d="M64 58 q6 5 12 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>')
    if mood == 'blocked':
        return ('<path d="M57 41 l8 2 M83 41 l-8 2" stroke="#2B2118" stroke-width="2" stroke-linecap="round"/>'
                '<circle cx="62" cy="48" r="2.6" fill="#2B2118"/><circle cx="78" cy="48" r="2.6" fill="#2B2118"/>'
                '<path d="M64 60 q6 -4 12 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>')
    if mood == 'wait':
        return ('<circle cx="62" cy="48" r="2.6" fill="#2B2118"/><circle cx="78" cy="48" r="2.6" fill="#2B2118"/>'
                '<path d="M65 59 h10" stroke="#2B2118" stroke-width="2" stroke-linecap="round"/>')
    if mood == 'human':
        return ('<circle cx="62" cy="48" r="2.6" fill="#2B2118"/><circle cx="78" cy="48" r="2.6" fill="#2B2118"/>'
                '<path d="M63 57 q7 6 14 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>')
    return ('<circle cx="64" cy="48" r="2.6" fill="#2B2118"/><circle cx="80" cy="48" r="2.6" fill="#2B2118"/>'  # work — 오른쪽을 본다
            '<path d="M66 58 q5 3 10 0" stroke="#2B2118" stroke-width="2" fill="none" stroke-linecap="round"/>')


def character_svg(name: str, mood: str, open_n: int, role: str = '', human: bool = False, size: int = 150) -> str:
    """(그림 파일이 없을 때) 책상에 앉은 캐릭터 한 장면 — 에이전트는 헤드셋, 사람은 넥타이 · 이름표. 서류 더미 높이 = 열린 일감"""
    skin, hair, shirt = pick(name, SKIN, 's'), pick(name, HAIR, 'h'), pick(name, SHIRT, 'c')
    style = int(hashlib.sha1(name.encode()).hexdigest(), 16) % 5
    screen = '#9CC3FF' if mood in ('work', 'over') else ('#E2E6EC' if mood == 'idle' else '#CDD3DC')
    sheets = min(18, (open_n + 2) // 3)
    stack = ''.join(f'<rect x="{4 + (i % 3)}" y="{97 - i * 4:.1f}" width="34" height="4" rx="1" fill="{"#fff" if i % 2 else "#FFF7E6"}" stroke="#9AA3B2" stroke-width=".8"/>' for i in range(sheets))
    if mood == 'over' and sheets:
        stack += f'<text x="21" y="{92 - sheets * 4:.0f}" text-anchor="middle" font-size="14" font-weight="800" fill="#C42B2B">!</text>'
    extra = ''
    if mood == 'idle':
        extra = ('<rect x="104" y="88" width="12" height="12" rx="2" fill="#fff" stroke="#9AA3B2"/><path d="M116 91 q5 0 5 4 q0 4 -5 4" stroke="#9AA3B2" fill="none"/>'
                 '<path d="M108 84 q2 -3 0 -6 M112 84 q2 -3 0 -6" stroke="#9AA3B2" fill="none"/>'
                 '<text x="96" y="30" font-size="13" font-weight="800" fill="#9AA3B2">z</text><text x="104" y="20" font-size="10" font-weight="800" fill="#9AA3B2">z</text>')
    if mood == 'blocked':
        extra = ('<rect x="92" y="6" width="44" height="22" rx="10" fill="#fff" stroke="#B45309"/><path d="M98 28 l-4 7 l9 -7" fill="#fff" stroke="#B45309"/>'
                 '<text x="114" y="21" text-anchor="middle" font-size="11" font-weight="800" fill="#B45309">⏳ 결정</text>')
    if mood == 'wait':
        extra = '<rect x="92" y="10" width="34" height="18" rx="9" fill="#fff" stroke="#9AA3B2"/><text x="109" y="23" text-anchor="middle" font-size="11" font-weight="800" fill="#6B7487">…</text>'
    gear = ('<path d="M49 47 Q49 26 70 25 Q91 26 91 47" stroke="#353D4F" stroke-width="3" fill="none"/>'
            '<rect x="44" y="42" width="8" height="13" rx="3" fill="#353D4F"/><rect x="88" y="42" width="8" height="13" rx="3" fill="#353D4F"/>'
            '<path d="M48 54 Q50 64 60 63" stroke="#353D4F" stroke-width="2" fill="none"/><circle cx="61" cy="63" r="2.2" fill="#353D4F"/>')
    if human:
        gear = ''
        body_extra = f'<path d="M70 74 l-4 5 l4 18 l4 -18Z" fill="#C42B2B"/><rect x="78" y="82" width="12" height="8" rx="1.5" fill="#fff" stroke="#9AA3B2" stroke-width=".8"/>'
    else:
        body_extra = ''
    tag = ''
    if role == 'PM':
        tag = '<rect x="2" y="4" width="28" height="16" rx="5" fill="#7C3AED"/><text x="16" y="16" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">PM</text>'
    arm = ('<path d="M52 84 Q60 96 92 96" stroke="{0}" stroke-width="9" fill="none" stroke-linecap="round"/>'
           '<path d="M88 84 Q98 92 112 95" stroke="{0}" stroke-width="9" fill="none" stroke-linecap="round"/>').format(shirt) if mood in ('work', 'over') else ''
    return f'''<svg viewBox="0 0 160 124" width="{size}" height="{size * 124 // 160}" role="img" aria-label="{html.escape(name)}">
<ellipse cx="80" cy="120" rx="74" ry="4" fill="rgba(18,23,34,.07)"/>
{'' if human else f'<rect x="100" y="44" width="52" height="38" rx="4" fill="#353D4F"/><rect x="103" y="47" width="46" height="31" rx="2" fill="{screen}"/><rect x="122" y="82" width="8" height="10" fill="#4B5468"/>'}
{'<rect x="102" y="40" width="46" height="44" rx="3" fill="#EEF1F5" stroke="#CDD3DC"/><rect x="108" y="48" width="34" height="5" rx="2" fill="#9AA3B2"/><rect x="108" y="58" width="26" height="5" rx="2" fill="#CDD3DC"/><rect x="108" y="68" width="30" height="5" rx="2" fill="#CDD3DC"/>' if human else ''}
<path d="M44 104 Q44 72 70 70 Q96 72 96 104Z" fill="{shirt}"/>{body_extra}
<rect x="64" y="62" width="12" height="10" fill="{skin}"/>
<circle cx="70" cy="46" r="21" fill="{skin}"/>
<circle cx="58" cy="54" r="3.4" fill="#F28B82" opacity=".45"/><circle cx="82" cy="54" r="3.4" fill="#F28B82" opacity=".45"/>
{hair_path(style, hair)}{face('human' if human else mood)}{gear}{arm}
<rect x="0" y="100" width="160" height="10" rx="3" fill="#C8A27A"/><rect x="6" y="110" width="148" height="8" fill="#A9825C"/>
{stack}{extra}{tag}
</svg>'''


# ── 그린 캐릭터(Codex image_gen) — office-chars/ 에 있으면 그것을 쓴다 ─────────────
CHARS = OUT / 'office-chars'
CAST = {  # 에이전트 → 캐릭터 번호(제품에서는 이름의 해시로 정하고, 바꿀 수 있게 한다)
    'echomind-world': 2, 'echomind-backend-and-app': 4, 'echomind-world-3d-assets-dev': 3, 'echomind-world-3d-front': 8,
    'echomind-world-3d-character-codex': 7, 'moai-echoworld-pm': 6, 'echomind-world-vr': 5, 'echomind-world-3d-character': 1,
    'moai-wiki': 3, 'moai-wiki-test': 7, 'moai-agent-platform': 5, 'moai-works': 1,
}
MANAGER_OF = {'김민준': 'a', '이서연': 'b'}


def cast_of(name: str) -> int:
    return CAST.get(name) or int(hashlib.sha1(name.encode()).hexdigest(), 16) % 8 + 1


def char_file(name: str, mood: str, human: bool, avatar: bool) -> str | None:
    if human:
        f = f'manager-{MANAGER_OF.get(name, "a")}-{"avatar" if avatar else ("busy" if mood == "busy" else "normal")}.webp'
    else:
        f = f'agent-{cast_of(name)}-{"avatar" if avatar else mood}.webp'
    return f if (CHARS / f).exists() else None


def character(name: str, mood: str, open_n: int, role: str = '', human: bool = False, size: int = 150) -> str:
    f = char_file(name, mood, human, avatar=False)
    if not f:
        return character_svg(name, 'human' if human and mood == 'busy' else mood, open_n, role, human, size)
    tag = '<span class="pmtag">PM</span>' if role == 'PM' else ''
    return f'<span class="cimg" style="width:{size}px">{tag}<img src="office-chars/{f}" alt="{html.escape(name)}" width="{size}" height="{size}"></span>'


def avatar(name: str, mood: str = 'work', human: bool = False, size: int = 40, dot: str = '') -> str:
    f = char_file(name, mood, human, avatar=True)
    ring = 'var(--n300)' if not dot else dot
    inner = (f'<img src="office-chars/{f}" alt="">' if f else character_svg(name, 'human' if human else mood, 0, human=human, size=size * 2))
    return f'<span class="av2" style="width:{size}px;height:{size}px;border-color:{ring}" title="">{inner}</span>'


# ── 조각 ─────────────────────────────────────────────────────────────────
# 깔끔하게(2026-12-13 사용자: 「좀더 깔끔하게 만들어봐」) — 색은 상태 점 · 쏠림 한 가지에만, 카드는 흰 바탕 · 얇은 테, 글은 꼭 필요한 것만.
DOT = {'over': 'var(--err)', 'work': 'var(--ok)', 'blocked': 'var(--warn)', 'wait': 'var(--n400)', 'idle': 'var(--n300)'}
MOOD_LABEL = {'over': '쏠림', 'work': '일하는 중', 'blocked': '막힘', 'wait': '대기', 'idle': '쉬는 중'}


def short(name: str) -> str:
    return name.replace('echomind-', '').replace('moai-echoworld-', '')


def stacked(counts: dict) -> str:
    if not sum(counts.values()):
        return '<div class="sbar"></div>'
    return '<div class="sbar">' + ''.join(f'<i style="flex:{counts[k]};background:{ST_FILL[k]}"></i>' for k in ST_ORDER if counts.get(k)) + '</div>'


def status(mood: str, extra: str = '') -> str:
    return f'<span class="st"><i style="background:{DOT[mood]}"></i>{MOOD_LABEL[mood]}{extra}</span>'


def stats(items) -> str:
    """요약 줄 — (이름, 값, 강조색 또는 '')"""
    return '<div class="stats">' + ''.join(f'<div><span>{k}</span><b style="{f"color:{c}" if c else ""}">{v}</b></div>' for k, v, c in items) + '</div>'


def desk(a) -> str:
    name, role, owner, st, mods, done7, hrs7, overdue, last, now = a
    n = open_of(a)
    mood = mood_of(a)
    extra = f' · 평균의 {n / AVG:.1f}배' if mood == 'over' else ''
    if now:
        line = f'<span class="muted">지금</span> #{now[0]} {html.escape(now[1])}'
    else:
        line = {'blocked': '보류 20건 — 사람의 결정을 기다림', 'wait': '등록만 2건 — 아직 손대지 않음'}.get(mood, '하는 일 없음')
        line = f'<span class="muted">{line}</span>'
    mod_txt = ' · '.join(m for m, _ in mods[:2]) + (f' <span class="muted">+{len(mods) - 2}</span>' if len(mods) > 2 else '')
    return f'''<a class="desk{" hot" if mood == "over" else ""}" href="office-agent.html">
<div class="scene">{character(name, mood, n, role, size=168)}</div>
<div class="dname" title="">{name}</div>
<div class="drow">{status(mood, extra)}<span class="muted">{last}</span></div>
<div class="dnow">{line}</div>
<div class="dopen"><b>{n}</b><span class="muted">열린 일감</span>{f'<span class="od">기한 넘김 {overdue}</span>' if overdue else ''}</div>{stacked(st)}
<div class="dmods">{mod_txt or '<span class="muted">맡은 모듈 없음</span>'}</div>
</a>'''


def manager(h) -> str:
    name, role, mg, asg, rq, rs, oldest, own = h
    wait = rq + rs
    right = (f'<a class="wait">확인 대기 <b>{wait}</b><span class="muted"> · 가장 오래 {oldest}</span></a>' if wait else '<span class="muted">확인 대기 없음</span>')
    return f'''<div class="mgr">{avatar(name, 'busy' if wait else 'normal', human=True, size=52)}
<div class="mgrb"><div class="mname">{name}</div><div class="muted">{role} · 관리 {mg} · 주인인 에이전트 {own}</div></div>{right}</div>'''


def heat() -> str:
    cols = [a for a in AGENTS if open_of(a)]
    head = ''.join(f'<th><div class="hh">{avatar(a[0], mood_of(a), size=30)}</div><div class="hn">{short(a[0])}</div></th>' for a in cols)
    rows = []
    for m in MODULES:
        cells, who, total = [], 0, 0
        for a in cols:
            c = dict(a[4]).get(m, 0)
            total += c
            who += 1 if c else 0
            alpha = 0 if not c else min(.9, .12 + c / 50)
            cells.append(f'<td><span class="cell" style="background:rgba(43,79,182,{alpha:.2f});color:{"#fff" if alpha > .5 else "var(--n700)"}">{c or ""}</span></td>')
        flag = ' <span class="solo">혼자</span>' if who == 1 and total >= 10 else ''
        rows.append(f'<tr><th class="mn">{m}</th>{"".join(cells)}<td class="tot">{total}{flag}</td></tr>')
    rows.append(f'<tr><th class="mn muted" colspan="{len(cols) + 2}">열린 일감이 없는 모듈 {IDLE_MODULES}개는 접어 둠</th></tr>')
    return f'<div class="heatwrap"><table class="heat"><thead><tr><th></th>{head}<th class="muted">모두</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>'


def share_bar() -> str:
    parts = []
    for a in sorted(AGENTS, key=open_of, reverse=True):
        n = open_of(a)
        if not n:
            continue
        big = n / TOTAL_OPEN > .12
        color = 'var(--err)' if mood_of(a) == 'over' else 'var(--n300)'
        parts.append(f'<i style="flex:{n};background:{color};color:{"#fff" if mood_of(a) == "over" else "var(--n700)"}">{f"{short(a[0])} {n * 100 // TOTAL_OPEN}%" if big else ""}</i>')
    return f'<div class="share">{"".join(parts)}</div><div class="muted cap">고르게 나누면 한 명에 {AVG:.0f}건</div>'


# ── 팀 사무실 무대 — 배경 그림(office-rooms/) 위에 책상에 앉은 캐릭터를 놓는다 ──────────
ROOMS = OUT / 'office-rooms'
THEME = {'moai-echoworld': 'neon', 'moai-wiki': 'library', 'moai-agent-platform': 'loft', 'moai-works': 'nordic', 'web': 'greenhouse'}
THEME_FALLBACK = {'neon': '#2A2F4F', 'library': '#3E5141', 'loft': '#9C5B45', 'nordic': '#E9E4DA', 'greenhouse': '#8FA88A'}
# 왼쪽 열린 바닥: 뒷줄 4 · 앞줄 4 (left %, bottom %, width %) — 오른쪽 유리방: 관리자 둘
BACK = [(3, 40, 15), (18, 40, 15), (33, 40, 15), (48, 40, 15)]
FRONT = [(1, 11, 17.5), (17.5, 11, 17.5), (34, 11, 17.5), (50.5, 11, 17.5)]
BOOTH = [(70.5, 16, 14), (84, 16, 14)]


def room_bg(key: str) -> str:
    theme = THEME.get(key, 'loft')
    f = ROOMS / f'room-{theme}.webp'
    return f"background:{THEME_FALLBACK[theme]} url('office-rooms/{f.name}') center/cover" if f.exists() else f'background:linear-gradient(180deg,{THEME_FALLBACK[theme]} 0 40%,#E8DCCB 40%)'


def sprite(name: str, mood: str, pos, *, human=False, role='', label=True, count=None, href='office-agent.html') -> str:
    left, bottom, width = pos
    img = character(name, mood, count or 0, '', human=human, size=200)
    tag = ''
    if label:
        dot = '#7C3AED' if human else DOT.get(mood, 'var(--n300)')
        cnt = f'<b>{count}</b>' if count else ''
        pm = '<em>PM</em>' if role == 'PM' else ''
        tag = f'<span class="tagx{" hot" if mood == "over" else ""}"><i style="background:{dot}"></i>{pm}{short(name)}{cnt}</span>'
    return f'<a class="spr{" hot" if mood == "over" else ""}" href="{href}" style="left:{left}%;bottom:{bottom}%;width:{width}%">{img}{tag}</a>'


def stage(key: str, agents, humans, *, mini=False) -> str:
    """agents: [(이름, 상태, 역할, 열린 일감)] · humans: [(이름, 바쁜지)]"""
    sprites = []
    order = sorted(agents, key=lambda a: -a[3])  # 일이 많은 에이전트가 앞줄 가운데
    front, back = order[:4], order[4:8]
    front = [front[i] for i in (2, 0, 1, 3) if i < len(front)]  # 가장 바쁜 에이전트가 앞줄 가운데
    for (n, m, r, c), pos in zip(back, BACK):
        sprites.append(sprite(n, m, pos, role=r, label=not mini, count=c))
    for (n, m, r, c), pos in zip(front, FRONT):
        sprites.append(sprite(n, m, pos, role=r, label=not mini, count=c))
    for (h, busy), pos in zip(humans, BOOTH):
        sprites.append(sprite(h, 'busy' if busy else 'normal', pos, human=True, label=not mini))
    booth = '' if mini else '<span class="boothlbl">관리자</span>'
    return f'<div class="stage{" mini" if mini else ""}" style="{room_bg(key)}">{booth}{"".join(sprites)}</div>'


STAGE_CSS = """
.stage{position:relative;aspect-ratio:3/2;border-radius:18px;overflow:hidden;box-shadow:0 1px 0 rgba(18,23,34,.04),0 12px 32px rgba(18,23,34,.10)}
.stage .spr{position:absolute;display:block;text-decoration:none;transition:transform .15s;transform-origin:50% 100%}
.stage .spr:hover{transform:scale(1.05);z-index:5}
.stage .spr .cimg{width:100%!important;filter:drop-shadow(0 6px 6px rgba(0,0,0,.18))}
.stage .spr svg{width:100%;height:auto}
.tagx{position:absolute;left:50%;bottom:-2px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:5px;white-space:nowrap;background:rgba(255,255,255,.92);backdrop-filter:blur(6px);color:var(--n800);font-size:11.5px;font-weight:700;border-radius:999px;padding:3px 9px;box-shadow:0 2px 8px rgba(0,0,0,.12)}
.tagx i{width:7px;height:7px;border-radius:50%}.tagx em{font-style:normal;font-size:10px;background:var(--n800);color:#fff;border-radius:4px;padding:0 4px}.tagx b{background:var(--n100);border-radius:999px;padding:0 6px;font-size:11px}
.tagx.hot{background:var(--err);color:#fff}.tagx.hot b{background:rgba(255,255,255,.25)}
.boothlbl{position:absolute;right:2.5%;top:44%;font-size:11px;font-weight:800;letter-spacing:.06em;color:#fff;background:rgba(18,23,34,.45);border-radius:6px;padding:2px 8px}
.stage.mini{border-radius:12px;box-shadow:none}.stage.mini .spr{pointer-events:none}
@media (max-width:600px){.tagx{font-size:9px;padding:1px 6px}.tagx b{display:none}.boothlbl{display:none}}
"""


CSS = """
.main{max-width:1320px}
.muted{color:var(--n500)}
.nb,.nb2{font-size:10px;background:var(--pri);color:#fff;border-radius:6px;padding:1px 5px;margin-left:4px;vertical-align:1px}
.back{color:var(--n500);font-weight:700;text-decoration:none}
.sub{color:var(--n500);font-size:13px;margin:-8px 0 18px}
.stats{display:flex;flex-wrap:wrap;gap:0;background:#fff;border:1px solid var(--n200);border-radius:14px;margin-bottom:24px}
.stats>div{flex:1;min-width:120px;padding:12px 18px;border-left:1px solid var(--n100)}.stats>div:first-child{border-left:0}
.stats span{display:block;font-size:12px;color:var(--n500)}.stats b{font-size:22px;font-weight:800}
h3.sec{font-size:13px;font-weight:800;color:var(--n500);margin:26px 0 10px;display:flex;align-items:baseline;gap:8px;letter-spacing:.02em}h3.sec small{font-weight:500;font-size:12px}
.st{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--n700)}.st i{width:8px;height:8px;border-radius:50%}
.cimg{position:relative;display:inline-block;line-height:0}.cimg img{display:block;width:100%;height:auto}
.pmtag{position:absolute;left:6px;top:6px;background:var(--n700);color:#fff;font-size:10px;font-weight:800;border-radius:5px;padding:2px 6px;line-height:1.2}
.av2{display:inline-grid;place-items:center;border-radius:50%;overflow:hidden;background:#EEF1F5;flex:none;border:0!important}.av2 img,.av2 svg{width:100%;height:100%;object-fit:cover}
/* 관리자 */
.mgrs{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.mgr{display:flex;gap:14px;align-items:center;background:#fff;border:1px solid var(--n200);border-radius:14px;padding:12px 16px}
.mgrb{flex:1;min-width:0}.mname{font-weight:800;font-size:15px}.mgrb .muted{font-size:12.5px}
.wait{font-size:13px;color:#5B21B6;background:#F5F1FF;border-radius:10px;padding:6px 12px;white-space:nowrap;text-decoration:none;font-weight:600}.wait b{font-weight:800}
/* 에이전트 책상 */
.desks{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
a.desk{display:flex;flex-direction:column;gap:6px;background:#fff;border:1px solid var(--n200);border-radius:16px;padding:10px 12px 14px;color:inherit;text-decoration:none;transition:box-shadow .15s,transform .15s}
a.desk:hover{box-shadow:0 8px 22px rgba(18,23,34,.08);transform:translateY(-1px)}
a.desk.hot{border-color:#F1B5B5;box-shadow:inset 0 3px 0 var(--err)}
.scene{display:grid;place-items:center;background:#F6F7F9;border-radius:12px;margin-bottom:4px}
.dname{font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.drow{display:flex;justify-content:space-between;align-items:center;font-size:12px}
a.desk.hot .st{color:var(--err)}
.dnow{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--n700)}
.dopen{display:flex;align-items:baseline;gap:6px;font-size:12px;margin-top:4px}.dopen b{font-size:20px}.od{margin-left:auto;color:var(--err);font-weight:700}
.sbar{display:flex;height:6px;border-radius:3px;overflow:hidden;background:var(--n100);gap:1px}.sbar i{display:block}
.dmods{font-size:12px;color:var(--n600);font-family:ui-monospace,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--n500);margin-top:12px}.legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
/* 에이전트 목록 */
.alist{background:#fff;border:1px solid var(--n200);border-radius:16px;overflow:hidden}
a.arow{display:grid;grid-template-columns:40px minmax(180px,1.3fr) 2fr 150px 1.2fr 70px;gap:14px;align-items:center;padding:10px 16px;border-top:1px solid var(--n100);color:inherit;text-decoration:none}
a.arow:first-child{border-top:0}a.arow:hover{background:var(--n25)}
a.arow.hot{box-shadow:inset 3px 0 0 var(--err)}a.arow.hot .st{color:var(--err)}
.an{font-weight:800;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.an .pm{font-size:10px;background:var(--n700);color:#fff;border-radius:4px;padding:1px 5px;vertical-align:1px}
.ac2{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ac4{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--n600);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ac5{font-size:12px;text-align:right}
.ac3 .dopen{margin:0 0 4px}.ac3 .dopen b{font-size:16px}
/* 쏠림 */
.panel{background:#fff;border:1px solid var(--n200);border-radius:16px;padding:18px 20px}
.lead{font-size:14px;margin:0 0 12px}.lead b{color:var(--err)}
.share{display:flex;height:28px;border-radius:8px;overflow:hidden;gap:2px}.share i{display:flex;align-items:center;padding-left:10px;font-style:normal;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden}
.cap{font-size:12px;margin-top:6px;text-align:right}
.heatwrap{overflow-x:auto;margin-top:18px}.heat{border-collapse:separate;border-spacing:4px;font-size:12px;min-width:700px;width:100%}
.heat th{font-weight:600;color:var(--n600);vertical-align:bottom}.heat th.mn{text-align:left;font-family:ui-monospace,Menlo,monospace;white-space:nowrap;position:sticky;left:0;background:#fff;padding-right:10px;font-weight:500}
.hh{display:grid;place-items:center;margin-bottom:4px}.hn{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;max-width:84px;margin:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.cell{display:grid;place-items:center;height:26px;border-radius:6px;font-weight:700;background:var(--n50)}
.heat td{text-align:center;white-space:nowrap}.heat td.tot{font-weight:800;text-align:left;padding-left:6px}
.solo{font-size:11px;font-weight:700;color:var(--warn);margin-left:4px}
.note{font-size:12.5px;color:var(--n600);background:transparent;border:0;border-top:1px solid var(--n200);border-radius:0;padding:14px 0 0;margin-top:28px}
.note .co{width:18px;height:18px;font-size:10px;background:var(--n500)}
@media (max-width:1200px){.desks{grid-template-columns:repeat(3,1fr)}}
@media (max-width:600px){.stats>div{min-width:33%;padding:10px 12px}.stats b{font-size:18px}.mgrs{grid-template-columns:1fr}.mgr{flex-wrap:wrap}.wait{width:100%}
.desks{grid-template-columns:1fr;gap:10px}
a.arow{grid-template-columns:36px 1fr 90px;gap:4px 10px;padding:10px 12px}a.arow .ac2{grid-column:2/4;grid-row:2;font-size:12px}a.arow .ac3{grid-column:3;grid-row:1}
a.desk{display:grid;grid-template-columns:96px 1fr;gap:4px 12px;align-items:center;padding:10px}
a.desk .scene{grid-row:1/7;margin:0}a.desk .scene .cimg,a.desk .scene svg{width:96px!important;height:auto}
.dopen{margin-top:0}}
"""


def sidebar(lobby: bool) -> str:
    side = SIDEBAR.replace('<div>프로젝트</div>', '<div>프로젝트</div><div class="%s">빌리지 <span class="nb2">새</span></div>' % ('on' if lobby else ''))
    return side.replace('<div class="on">웹 서비스</div><div>모바일 앱</div><div>보안 점검</div>',
                        f'<div class="{"" if lobby else "on"}">에코월드</div><div>moai-wiki</div><div>moai-agent-platform</div><div>moai-works</div><div>web</div>')


def page(title: str, body: str, extra_css: str = '', lobby: bool = False) -> str:
    return (f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{title}</title><style>{CSS_BASE}{CSS}{STAGE_CSS}{extra_css}</style></head><body><div class="app">{sidebar(lobby)}'
            f'<main class="main">{body}</main></div><div class="mock-tag">목업</div></body></html>')


def header() -> str:
    tabs = ''.join(f'<span class="tab{" on" if t == "팀 사무실" else ""}">{t}{"<span class=nb>새</span>" if t == "팀 사무실" else ""}</span>' for t in ('목록', 'WBS', '칸반', '팀 사무실'))
    return f'''<div class="eyebrow"><a class="back" href="office-village.html">← 워크스페이스 A (회사)</a></div>
<div class="h4">에코월드 <span><span class="btn pri">+ 새 일감</span></span></div>
<div class="tabs">{tabs}</div>'''


def agent_row(a) -> str:
    name, role, owner, st, mods, done7, hrs7, overdue, last, now = a
    n = open_of(a)
    mood = mood_of(a)
    extra = f' · 평균의 {n / AVG:.1f}배' if mood == 'over' else ''
    nowt = f'#{now[0]} {html.escape(now[1])}' if now else {'blocked': '보류 20건 — 사람의 결정을 기다림', 'wait': '등록만 2건 — 손대지 않음'}.get(mood, '하는 일 없음')
    mod_txt = ' · '.join(m for m, _ in mods[:2]) + (f' +{len(mods) - 2}' if len(mods) > 2 else '')
    return f'''<a class="arow{" hot" if mood == "over" else ""}" href="office-agent.html">{avatar(name, mood, size=40)}
<div class="ac1"><div class="an">{name}{' <span class="pm">PM</span>' if role == 'PM' else ''}</div>{status(mood, extra)}</div>
<div class="ac2 {'muted' if not now else ''}">{nowt}</div>
<div class="ac3"><div class="dopen"><b>{n}</b>{f'<span class="od">기한 넘김 {overdue}</span>' if overdue else ''}</div>{stacked(st)}</div>
<div class="ac4 hide-m">{mod_txt or '—'}</div><div class="ac5 muted hide-m">{last}</div></a>'''


def office_body() -> str:
    over = AGENTS[0]
    working = sum(1 for a in AGENTS if mood_of(a) in ('work', 'over'))
    legend = '<div class="legend">' + ''.join(f'<span><i style="background:{DOT[m]}"></i>{MOOD_LABEL[m]}</span>' for m in DOT) + '<span><i style="background:#7C3AED"></i>관리자(사람)</span></div>'
    agents = [(a[0], mood_of(a), a[1], open_of(a)) for a in AGENTS]
    humans = [(h[0], h[4] + h[5] > 0) for h in HUMANS]
    return f'''{header()}
{stats([('일하는 에이전트', f'{working} / {len(AGENTS)}', ''), ('열린 일감', TOTAL_OPEN, ''), ('쏠림', f'{open_of(over) * 100 // TOTAL_OPEN}%', 'var(--err)'),
        ('확인 대기', 3, '#5B21B6'), ('기한 넘김', 5, 'var(--warn)')])}
{stage('moai-echoworld', agents, humans)}{legend}
<h3 class="sec">관리자 <small>사람</small></h3>
<div class="mgrs">{"".join(manager(h) for h in HUMANS)}</div>
<h3 class="sec">에이전트 <small>{len(AGENTS)}명 · 일 많은 순</small></h3>
<div class="alist">{"".join(agent_row(a) for a in sorted(AGENTS, key=open_of, reverse=True))}</div>
<h3 class="sec">쏠림</h3>
<div class="panel"><p class="lead"><b>{over[0]}</b> 에 열린 일감의 {open_of(over) * 100 // TOTAL_OPEN}% ({open_of(over)}건)가 몰려 있다. 나눌 만한 동료: <b style="color:var(--n800)">world-3d-front</b> (열린 1 · 7일 완료 71)</p>
{share_bar()}{heat()}</div>
<div class="note"><b>읽는 법</b> — 팀 사무실 = 프로젝트. 유리방이 관리자(사람 — 넥타이 · 사원증), 바닥이 에이전트(헤드셋). 그림이 상태를 보인다: 일하는 중(모니터) · 쏠림(높이 쌓인 서류 · 땀 — 평균의 2배 이상이거나 몫 50% 이상) · 막힘(모래시계 — 열린 일감이 모두 보류 · 확인 대기) · 대기(…) · 쉬는 중(커피).
이름표의 숫자 = 열린 일감. 일이 많은 에이전트가 앞줄에 앉는다. 누르면 그 자리. 담당 모듈은 열린 일감에 붙은 모듈에서 센다. 숫자는 api 한 곳이 모은다(issue.read).</div>'''


def office() -> str:
    return page('프로젝트 사무실 목업', office_body())


def office_agent() -> str:
    a = AGENTS[0]
    name, role, owner, st, mods, done7, hrs7, overdue, last, _ = a
    n = open_of(a)
    days = [('월', 14), ('화', 11), ('수', 18), ('목', 9), ('금', 16), ('토', 12), ('일', 10)]
    spark = ''.join(f'<div class="dcol"><div class="dbar" style="height:{d[1] * 3.4:.0f}px"></div><span>{d[0]}</span></div>' for d in days)
    issues = [('IN_PROGRESS', 2231, '월드 서버 존 경계 동기화', 'world-server', ''), ('IN_PROGRESS', 2229, 'NPC 길찾기 캐시', 'world-data', ''),
              ('TESTING', 2214, '날씨 이벤트 방송', 'world-server', ''), ('ON_HOLD', 2198, '지형 편집 도구 권한', 'world-tool', ''),
              ('NEW', 2245, '존 이동 로딩 화면', 'world-3d', '기한 넘김'), ('NEW', 2246, '아이템 드롭 표', 'world-data', '')]
    rows = ''.join(f'<div class="irow"><span class="chip st-{s}">{ST_NAME[s]}</span><span class="muted">#{no}</span><span class="it">{html.escape(t)}</span>'
                   f'{f"<span class=od2>{x}</span>" if x else f"<span class=muted>{m}</span>"}</div>' for s, no, t, m, x in issues)
    mates = [b for b in AGENTS if b[0] in ('echomind-world-3d-front', 'echomind-world-3d-assets-dev')]
    mate_html = ''.join(f'<div class="mate">{avatar(b[0], mood_of(b), size=40)}<div><b>{b[0]}</b><div class="muted">열린 {open_of(b)} · 7일 완료 {b[5]}</div></div></div>' for b in mates)
    css = """.dim2{position:fixed;inset:0;background:rgba(12,16,24,.32);z-index:7}
.drawer{position:fixed;right:0;top:0;bottom:0;width:520px;max-width:100vw;background:#fff;z-index:8;box-shadow:-12px 0 32px rgba(18,23,34,.14);overflow:auto;padding:20px 24px}
.dtop{display:flex;justify-content:flex-end}.x{font-size:18px;color:var(--n500)}
.dhd{display:flex;gap:16px;align-items:center}.dhd .scene{width:150px;flex:none;margin:0}.dhd .scene svg{width:100%;height:auto}
.dhd h4{margin:0 0 6px;font-size:17px}.dhd .muted{font-size:12.5px;margin-top:4px}
.dstats{display:grid;grid-template-columns:repeat(4,1fr);margin:18px 0 6px;border:1px solid var(--n200);border-radius:12px}
.dstats div{padding:10px 12px;border-left:1px solid var(--n100)}.dstats div:first-child{border-left:0}.dstats span{display:block;font-size:11.5px;color:var(--n500)}.dstats b{font-size:18px}
.dsec{margin-top:22px}.dsec h5{margin:0 0 8px;font-size:12px;color:var(--n500);font-weight:800}
.irow{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--n100);font-size:13px}.it{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.od2{color:var(--err);font-size:12px;font-weight:700}
.more{display:inline-block;margin-top:10px;font-size:13px;font-weight:700;color:var(--pri)}
.spark{display:flex;gap:12px;align-items:flex-end;height:76px}.dcol{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:var(--n500)}.dbar{width:20px;background:var(--pri-l);border-radius:4px}
.mods2{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;color:var(--n700);line-height:1.9}.mods2 b{color:var(--pri);margin:0 10px 0 4px}
.mate{display:flex;gap:10px;align-items:center;padding:6px 0;font-size:13px}.mate .muted{font-size:12px}
@media (max-width:600px){.drawer{padding:16px}.dhd .scene{width:110px}.dstats{grid-template-columns:repeat(2,1fr)}.dstats div:nth-child(3){border-left:0}}"""
    drawer = f'''<div class="dim2"></div><aside class="drawer"><div class="dtop"><span class="x">✕</span></div>
<div class="dhd"><div class="scene">{character(name, mood_of(a), n, role, size=150)}</div><div>
<h4>{name}</h4>{status(mood_of(a), f' · 평균의 {n / AVG:.1f}배')}<div class="muted">{role} · 주인 {owner} · {last}</div></div></div>
<div class="dstats"><div><span>열린 일감</span><b>{n}</b></div><div><span>기한 넘김</span><b style="color:var(--err)">{overdue}</b></div><div><span>7일 완료</span><b>{done7}</b></div><div><span>7일 시간</span><b>{hrs7:g}h</b></div></div>
{stacked(st)}
<div class="dsec"><h5>지금 · 다음</h5>{rows}<a class="more">{n}건 모두 일감 목록에서 →</a></div>
<div class="dsec"><h5>맡은 모듈</h5><div class="mods2">{"".join(f"{m}<b>{c}</b>" for m, c in mods)}</div></div>
<div class="dsec"><h5>7일 — 끝낸 일감</h5><div class="spark">{spark}</div></div>
<div class="dsec"><h5>나눌 만한 동료 <span class="muted" style="font-weight:500">— 같은 모듈 · 여유 있음 (보여 주기만)</span></h5>{mate_html}</div>
</aside>'''
    return page('프로젝트 사무실 목업 — 에이전트 자리', office_body() + drawer, css)


# ── 사무실 모음(워크스페이스) ────────────────────────────────────────────────
# (이름, key, 에이전트[(이름, 상태, 역할)], 사람[이름], 열린 일감, 쏠림 %(없으면 None), 확인 대기, 한 줄)
PROJECTS = [
    ('에코월드', 'moai-echoworld', [(a[0], mood_of(a), a[1]) for a in AGENTS], ['김민준', '이서연'], TOTAL_OPEN, 64, 3,
     'echomind-world 에 58건이 몰림'),
    ('moai-wiki', 'moai-wiki', [('moai-wiki', 'work', '개발'), ('moai-wiki-test', 'idle', '개발')], ['김민준'], 18, None, 0, '한 에이전트가 모두 맡음'),
    ('moai-agent-platform', 'moai-agent-platform', [('moai-agent-platform', 'work', '개발'), ('moai-wiki', 'idle', '개발')], ['김민준'], 10, None, 0, '진행 2 · 보류 8'),
    ('moai-works', 'moai-works', [('moai-works', 'blocked', '개발'), ('moai-wiki', 'idle', '개발')], ['김민준'], 1, None, 1, '요구사항 확인을 기다림'),
    ('web', 'web', [('moai-works', 'wait', '개발')], ['김민준', '이서연'], 5, None, 0, '등록만 5건 — 손대지 않음'),
]


def room(pj) -> str:
    name, key, agents, humans, open_n, over, wait, line = pj
    working = sum(1 for _, m, _ in agents if m in ('work', 'over'))
    seats = ''.join(f'<span class="seat">{avatar(n, m, size=48)}<i style="background:{DOT[m]}"></i></span>' for n, m, _ in agents[:6])
    if len(agents) > 6:
        seats += f'<span class="seat more">+{len(agents) - 6}</span>'
    heads = ''.join(f'<span class="seat">{avatar(h, "busy" if wait else "normal", human=True, size=48)}</span>' for h in humans)
    tone = 'var(--err)' if over else ('#5B21B6' if wait else 'var(--n600)')
    signal = f'쏠림 {over}% · {line}' if over else (f'확인 대기 {wait} · {line}' if wait else line)
    return f'''<a class="office{" off" if not working else ""}" href="office.html">
<div class="ohd"><div><div class="pname">{name}</div><div class="pkey">{key}</div></div>{status("work" if working else "idle", "") if False else f'<span class="lamp{" on" if working else ""}">{"일하는 중 " + str(working) if working else "조용함"}</span>'}</div>
<div class="inside"><div class="grp">{heads}</div><span class="sep"></span><div class="grp">{seats}</div></div>
<div class="signal" style="color:{tone}">{signal}</div>
<div class="ofoot muted">에이전트 {len(agents)} · 사람 {len(humans)} · 열린 일감 {open_n}</div>
</a>'''


LOBBY_CSS = """
.offices{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
a.office{display:flex;flex-direction:column;background:#fff;border:1px solid var(--n200);border-radius:18px;padding:16px 18px;color:inherit;text-decoration:none;transition:box-shadow .15s,transform .15s}
a.office:hover{box-shadow:0 10px 26px rgba(18,23,34,.08);transform:translateY(-1px)}
.ohd{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.pname{font-weight:800;font-size:16px}.pkey{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--n500);margin-top:2px}
.lamp{font-size:12px;font-weight:700;color:var(--n500);white-space:nowrap;display:inline-flex;align-items:center;gap:6px}.lamp:before{content:'';width:8px;height:8px;border-radius:50%;background:var(--n300)}
.lamp.on{color:var(--ok)}.lamp.on:before{background:var(--ok)}
.inside{display:flex;align-items:center;gap:12px;background:#F6F7F9;border-radius:14px;padding:14px;margin:14px 0 12px;min-height:80px}
a.office.off .inside{opacity:.6}
.grp{display:flex;flex-wrap:wrap;gap:8px}.sep{width:1px;align-self:stretch;background:var(--n200)}
.seat{position:relative;display:inline-grid}.seat>i{position:absolute;right:1px;bottom:1px;width:11px;height:11px;border-radius:50%;border:2px solid #F6F7F9}
.seat.more{width:48px;height:48px;border-radius:50%;background:#fff;display:grid;place-items:center;font-size:12px;font-weight:800;color:var(--n500)}
.signal{font-size:13px;font-weight:700}
.ofoot{font-size:12px;margin-top:4px}
@media (max-width:1200px){.offices{grid-template-columns:repeat(2,1fr)}}
@media (max-width:600px){.offices{grid-template-columns:1fr}.inside{flex-wrap:wrap}.sep{display:none}}
"""


def lobby() -> str:
    agents = sum(len(p[2]) for p in PROJECTS)
    working = sum(1 for p in PROJECTS for _, m, _ in p[2] if m in ('work', 'over'))
    body = f"""<div class="eyebrow">워크스페이스 A</div>
<div class="h4">사무실</div>
<div class="sub">프로젝트마다 사무실 하나. 왼쪽이 관리자(사람), 오른쪽이 에이전트 — 누르면 들어간다.</div>
{stats([('사무실', len(PROJECTS), ''), ('일하는 에이전트', f'{working} / {agents}', ''), ('열린 일감', sum(p[4] for p in PROJECTS), ''), ('쏠린 사무실', 1, 'var(--err)'), ('나에게 확인 대기', 4, '#5B21B6')])}
<div class="offices">{"".join(room(p) for p in PROJECTS)}</div>
<div class="note"><b>읽는 법</b> — 얼굴 오른쪽 아래 점이 상태(초록 일하는 중 · 빨강 쏠림 · 주황 막힘 · 회색 대기 · 연회색 쉬는 중). 일하는 에이전트가 없으면 사무실이 흐려진다.
아래 한 줄은 그 사무실에서 지금 알아야 할 한 가지(쏠림 · 확인 대기 · 막힘). 읽을 수 있는 프로젝트만 보인다(issue.read), 보관한 프로젝트는 빠진다.</div>"""
    return page('사무실 모음 목업', body, LOBBY_CSS, lobby=True)



# ══ 장면 화면 — 회사 빌리지 · 팀 사무실 (2026-12-13 사용자: 「회사 빌리지를 만들가? 그 빌리지에 팀별로 사무실 건물이 각자 따로 있어」
#    · 「그 느낌을 살릴려면 지금 같은 디자인은 전혀 안맞지?」) — 그림이 화면을 채우고, UI 는 그 위에 떠 있는 유리 패널 · 간판 · 이름표 · 말풍선만.
VILLAGE = OUT / 'office-village'
BLDG = {'neon': 'bldg-neon', 'library': 'bldg-library', 'loft': 'bldg-loft', 'nordic': 'bldg-nordic', 'greenhouse': 'bldg-greenhouse'}
# 건물 자리(left %, top %, width %) — 가운데 광장을 둘러싼다. 마지막 자리는 「새 팀」 빈 터
LOTS = [(26, 1, 20), (56, 6, 19), (2, 31, 20), (78, 31, 20), (24, 60, 19), (57, 61, 18)]  # 위 둘 · 왼쪽 · 오른쪽 · 아래 둘 — 길(대각선) 사이 잔디


def vimg(name: str) -> str | None:
    f = VILLAGE / f'{name}.webp'
    return f'office-village/{f.name}' if f.exists() else None


def building(pj, lot) -> str:
    name, key, agents, humans, open_n, over, wait, line = pj
    left, top, width = lot
    working = sum(1 for _, m, _ in agents if m in ('work', 'over'))
    src = vimg(BLDG[THEME[key]])
    art = f'<img src="{src}" alt="">' if src else f'<div class="bph" style="background:{THEME_FALLBACK[THEME[key]]}"></div>'
    faces = ''.join(avatar(n, m, size=22) for n, m, _ in agents[:4]) + (f'<span class="fmore">+{len(agents) - 4}</span>' if len(agents) > 4 else '')
    bubble = ''
    if over:
        bubble = f'<span class="bub err">쏠림 {over}%</span>'
    elif wait:
        bubble = f'<span class="bub rv">확인 {wait}</span>'
    zz = '' if working else '<span class="zz">z z</span>'
    return f'''<a class="bldg{" quiet" if not working else ""}" href="office.html" style="left:{left}%;top:{top}%;width:{width}%">{bubble}{zz}{art}
<span class="sign"><b>{name}</b><span class="faces">{faces}</span><i style="background:{"var(--ok)" if working else "var(--n300)"}"></i></span></a>'''


def empty_lot(lot) -> str:
    left, top, width = lot
    src = vimg('bldg-empty')
    art = f'<img src="{src}" alt="">' if src else '<div class="bph" style="background:#D9D2C3"></div>'
    return f'<a class="bldg lot" style="left:{left}%;top:{top}%;width:{width}%">{art}<span class="sign new"><b>+ 새 팀</b><span class="muted">프로젝트 만들기</span></span></a>'


SCENE_CSS = """
.main{max-width:none;padding:18px 22px}
.world{position:relative;width:100%;aspect-ratio:3/2;border-radius:22px;overflow:hidden;box-shadow:0 18px 44px rgba(18,23,34,.16);background:#BFD8A8}
.world>.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.glass{background:rgba(255,255,255,.78);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.7);border-radius:16px;box-shadow:0 8px 24px rgba(18,23,34,.12)}
.hud{position:absolute;z-index:20;display:flex;align-items:center;gap:10px}
.hud.tl{left:18px;top:18px;padding:12px 16px;flex-direction:column;align-items:flex-start;gap:2px}
.hud.tl .t{font-size:20px;font-weight:800;letter-spacing:-.01em}.hud.tl .s{font-size:12.5px;color:var(--n600)}
.hud.tr{right:18px;top:18px;gap:8px}
.chipx{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;font-size:12.5px;font-weight:700;color:var(--n700);text-decoration:none;white-space:nowrap}
.chipx b{font-size:15px;color:var(--n800)}.chipx.err b{color:var(--err)}.chipx.rv b{color:#5B21B6}.chipx.wr b{color:var(--warn)}
.hud.bl{left:18px;bottom:16px;padding:8px 12px;font-size:12px;color:var(--n600);gap:12px}.hud.bl i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
.hud.br{right:18px;bottom:16px}
.btnx{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;font-weight:800;font-size:13.5px;color:var(--n800);text-decoration:none}
.backx{color:var(--n600);font-size:12.5px;font-weight:700;text-decoration:none}
/* 빌리지 건물 */
.bldg{position:absolute;display:block;text-decoration:none;transition:transform .2s;transform-origin:50% 80%;z-index:2}
.bldg img{width:100%;display:block;filter:drop-shadow(0 10px 10px rgba(30,40,20,.22))}
.bldg .bph{width:100%;aspect-ratio:1;border-radius:24px;opacity:.85}
.bldg:hover{transform:translateY(-4px) scale(1.03);z-index:6}
.bldg.quiet img{filter:saturate(.55) brightness(.92) drop-shadow(0 10px 10px rgba(30,40,20,.18))}
.sign{position:absolute;left:50%;bottom:-4%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;white-space:nowrap;padding:6px 10px 6px 12px;border-radius:999px;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);box-shadow:0 6px 16px rgba(18,23,34,.18);font-size:13px;color:var(--n800)}
.sign>i{width:9px;height:9px;border-radius:50%}
.faces{display:flex}.faces .av2{margin-left:-6px;box-shadow:0 0 0 2px #fff}.faces .av2:first-child{margin-left:0}
.fmore{font-size:11px;font-weight:800;color:var(--n500);margin-left:4px}
.sign.new{flex-direction:column;gap:0;border-radius:14px;padding:6px 14px;background:rgba(255,255,255,.82)}.sign.new .muted{font-size:11px}
.bub{position:absolute;left:50%;top:2%;transform:translateX(-50%);font-size:12.5px;font-weight:800;color:#fff;border-radius:12px;padding:5px 11px;z-index:3;box-shadow:0 6px 14px rgba(0,0,0,.2);white-space:nowrap;animation:bob 2.4s ease-in-out infinite}
.bub:after{content:'';position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:inherit}
.bub.err{background:var(--err);border-top-color:var(--err)}.bub.rv{background:#7C3AED;border-top-color:#7C3AED}
@keyframes bob{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,-4px)}}
.zz{position:absolute;right:22%;top:14%;font-weight:800;color:#fff;font-size:16px;text-shadow:0 2px 6px rgba(0,0,0,.35);z-index:3;letter-spacing:2px}
/* 팀 사무실 — 무대가 화면을 채운다 */
.pan{position:absolute;inset:0}.ground{position:absolute;inset:0}.ground>.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.world .stage{position:absolute;inset:0;border-radius:0;box-shadow:none;aspect-ratio:auto}
.swipe{display:none}
.ptabs{display:flex;gap:4px;margin:0 0 12px}.ptabs span{padding:7px 14px;border-radius:999px;font-size:13px;font-weight:700;color:var(--n500)}.ptabs .on{background:var(--n800);color:#fff}
.ptop{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.ptop .t{font-size:22px;font-weight:800}
/* 옆 패널 */
.sheet{position:absolute;right:14px;top:14px;bottom:14px;width:430px;max-width:calc(100% - 28px);z-index:30;overflow:auto;padding:18px 20px;border-radius:20px;background:rgba(255,255,255,.93)}
.sheet h4{margin:0;font-size:18px}.sheet .x{position:absolute;right:16px;top:14px;color:var(--n500);font-size:18px}
.sheet .dsec{margin-top:18px}.sheet h5{margin:0 0 8px;font-size:12px;color:var(--n500);font-weight:800}
.shade{position:absolute;inset:0;background:rgba(12,16,24,.18);z-index:25}
@media (max-width:600px){.main{padding:10px}.world{border-radius:16px;aspect-ratio:auto;height:66vh}
.pan{overflow-x:auto;scrollbar-width:none}.pan .stage,.pan .ground{right:auto;width:auto;height:100%;aspect-ratio:3/2}
.swipe{display:block;position:absolute;right:10px;top:12px;z-index:21;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;color:var(--n600)}.hud.tl{left:10px;top:10px;padding:8px 12px}.hud.tl .t{font-size:16px}
.hud.tr{left:10px;right:10px;top:auto;bottom:10px;flex-wrap:wrap;justify-content:flex-start;gap:6px}.chipx{padding:6px 9px;font-size:11px}.chipx b{font-size:13px}
.hud.bl{display:none}.hud.br{display:none}.sign{font-size:10px;padding:3px 7px;gap:4px}.faces{display:none}.bub{font-size:10px;padding:3px 7px}.zz{font-size:11px}
.sheet{position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;max-width:none;max-height:78vh;border-radius:20px 20px 0 0}}
"""

VILLAGE_LEGEND = ('<div class="hud bl glass"><span><i style="background:var(--ok)"></i>불 켜짐 — 일하는 에이전트가 있다</span>'
                  '<span><i style="background:var(--n300)"></i>조용함</span><span><i style="background:var(--err)"></i>말풍선 = 지금 볼 것</span></div>')


def village() -> str:
    agents = sum(len(p[2]) for p in PROJECTS)
    working = sum(1 for p in PROJECTS for _, m, _ in p[2] if m in ('work', 'over'))
    bg = vimg('village-ground')
    bg_html = f'<img class="bg" src="{bg}" alt="">' if bg else ''
    order = sorted(PROJECTS, key=lambda p: -p[4])
    blds = ''.join(building(p, lot) for p, lot in zip(order, LOTS)) + empty_lot(LOTS[len(order)])
    body = f'''<div class="world"><div class="pan"><div class="ground">{bg_html}{blds}</div></div><span class="swipe glass">← 밀어서 둘러보기 →</span>
<div class="hud tl glass"><span class="s">회사</span><span class="t">워크스페이스 A</span><span class="s">팀 {len(PROJECTS)} · 에이전트 {agents} (일하는 {working}) · 사람 2</span></div>
<div class="hud tr"><a class="chipx glass">열린 일감 <b>{sum(p[4] for p in PROJECTS)}</b></a><a class="chipx glass err">쏠린 팀 <b>1</b></a><a class="chipx glass rv">나에게 확인 대기 <b>4</b> →</a></div>
{VILLAGE_LEGEND}</div>
<div class="note"><b>읽는 법</b> — 워크스페이스 = 회사 빌리지, 프로젝트 = 팀 건물. 건물을 누르면 그 팀 사무실로 들어간다. 간판 = 팀 이름 · 에이전트 얼굴 · 불(일하는 에이전트가 있으면 초록). 일하는 에이전트가 없으면 건물이 흐려지고 z z.
말풍선 = 그 팀에서 지금 볼 한 가지(빨강 쏠림 · 보라 나에게 확인 대기). 빈 터 「+ 새 팀」은 프로젝트 만들기(권한 있을 때만). 읽을 수 있는 프로젝트만, 보관한 것은 빠진다. 건물 모양은 팀마다 고를 수 있다(기본은 이름에서).</div>'''
    return page('회사 빌리지 목업', body, SCENE_CSS, lobby=True)


def team_scene(sheet: str = '') -> str:
    over = AGENTS[0]
    working = sum(1 for a in AGENTS if mood_of(a) in ('work', 'over'))
    agents = [(a[0], mood_of(a), a[1], open_of(a)) for a in AGENTS]
    humans = [(h[0], h[4] + h[5] > 0) for h in HUMANS]
    tabs = ''.join(f'<span class="{"on" if t == "팀 사무실" else ""}">{t}</span>' for t in ('목록', 'WBS', '칸반', '팀 사무실'))
    legend = ('<div class="hud bl glass">' + ''.join(f'<span><i style="background:{DOT[m]}"></i>{MOOD_LABEL[m]}</span>' for m in DOT)
              + '<span><i style="background:#7C3AED"></i>관리자</span></div>')
    return f'''<div class="ptop"><div><a class="backx" href="office-village.html">← 회사 빌리지</a><div class="t">에코월드</div></div><span class="btn pri">+ 새 일감</span></div>
<div class="ptabs">{tabs}</div>
<div class="world"><div class="pan">{stage('moai-echoworld', agents, humans)}</div><span class="swipe glass">← 밀어서 둘러보기 →</span>
<div class="hud tl glass"><span class="s">팀 사무실 · moai-echoworld</span><span class="t">에이전트 {len(AGENTS)} · 관리자 {len(HUMANS)}</span><span class="s">일하는 {working} · 열린 일감 {TOTAL_OPEN}</span></div>
<div class="hud tr"><a class="chipx glass err">쏠림 <b>{open_of(over) * 100 // TOTAL_OPEN}%</b></a><a class="chipx glass rv">확인 대기 <b>3</b></a><a class="chipx glass wr">기한 넘김 <b>5</b></a></div>
{legend}<div class="hud br"><a class="btnx glass" href="office-report.html">팀 리포트 ▸</a></div>{sheet}</div>
<div class="note"><b>읽는 법</b> — 유리방 = 관리자(사람 — 넥타이 · 사원증), 바닥 = 에이전트(헤드셋). 그림이 상태: 일하는 중(모니터) · 쏠림(높이 쌓인 서류 · 땀) · 막힘(모래시계) · 대기(…) · 쉬는 중(커피). 이름표 숫자 = 열린 일감, 일이 많은 에이전트가 앞줄.
캐릭터를 누르면 그 자리(오른쪽 패널), 「팀 리포트」는 쏠림 · 모듈 × 에이전트 · 에이전트 목록. 사무실 배경은 팀마다 다르다(이 팀은 네온 스튜디오).</div>'''


def office() -> str:
    return page('팀 사무실 목업', team_scene(), SCENE_CSS)


def office_agent() -> str:
    a = AGENTS[0]
    name, role, owner, st, mods, done7, hrs7, overdue, last, _ = a
    n = open_of(a)
    issues = [('IN_PROGRESS', 2231, '월드 서버 존 경계 동기화', ''), ('IN_PROGRESS', 2229, 'NPC 길찾기 캐시', ''), ('TESTING', 2214, '날씨 이벤트 방송', ''),
              ('ON_HOLD', 2198, '지형 편집 도구 권한', ''), ('NEW', 2245, '존 이동 로딩 화면', '기한 넘김')]
    rows = ''.join(f'<div class="irow"><span class="chip st-{s}">{ST_NAME[s]}</span><span class="muted">#{no}</span><span class="it">{html.escape(t)}</span>'
                   f'{f"<span class=od2>{x}</span>" if x else ""}</div>' for s, no, t, x in issues)
    days = [14, 11, 18, 9, 16, 12, 10]
    spark = ''.join(f'<div class="dcol"><div class="dbar" style="height:{d * 3:.0f}px"></div><span>{w}</span></div>' for d, w in zip(days, '월화수목금토일'))
    mates = [b for b in AGENTS if b[0] in ('echomind-world-3d-front', 'echomind-world-3d-assets-dev')]
    mate_html = ''.join(f'<div class="mate">{avatar(b[0], mood_of(b), size=36)}<div><b>{short(b[0])}</b><div class="muted">열린 {open_of(b)} · 7일 완료 {b[5]}</div></div></div>' for b in mates)
    sheet = f'''<div class="shade"></div><aside class="sheet glass"><span class="x">✕</span>
<div class="dhd"><div class="scene">{character(name, mood_of(a), n, role, size=130)}</div><div><h4>{name}</h4>{status(mood_of(a), f' · 평균의 {n / AVG:.1f}배')}<div class="muted" style="font-size:12.5px;margin-top:4px">{role} · 주인 {owner} · {last}</div></div></div>
<div class="dstats"><div><span>열린</span><b>{n}</b></div><div><span>기한 넘김</span><b style="color:var(--err)">{overdue}</b></div><div><span>7일 완료</span><b>{done7}</b></div><div><span>7일</span><b>{hrs7:g}h</b></div></div>
{stacked(st)}
<div class="dsec"><h5>지금 · 다음</h5>{rows}<a class="more">{n}건 모두 일감 목록에서 →</a></div>
<div class="dsec"><h5>맡은 모듈</h5><div class="mods2">{"".join(f"{m}<b>{c}</b>" for m, c in mods)}</div></div>
<div class="dsec"><h5>7일 — 끝낸 일감</h5><div class="spark">{spark}</div></div>
<div class="dsec"><h5>나눌 만한 동료 <span class="muted" style="font-weight:500">— 같은 모듈 · 여유 (보여 주기만)</span></h5>{mate_html}</div></aside>'''
    css = SCENE_CSS + """.dhd{display:flex;gap:14px;align-items:center}.dhd .scene{width:120px;flex:none;margin:0;background:transparent}
.dstats{display:grid;grid-template-columns:repeat(4,1fr);margin:16px 0 8px;border:1px solid var(--n200);border-radius:12px;background:#fff}
.dstats div{padding:8px 10px;border-left:1px solid var(--n100)}.dstats div:first-child{border-left:0}.dstats span{display:block;font-size:11px;color:var(--n500)}.dstats b{font-size:17px}
.irow{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--n100);font-size:13px}.it{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.od2{color:var(--err);font-size:12px;font-weight:700}
.more{display:inline-block;margin-top:8px;font-size:13px;font-weight:700;color:var(--pri)}
.spark{display:flex;gap:12px;align-items:flex-end;height:64px}.dcol{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:var(--n500)}.dbar{width:18px;background:var(--pri-l);border-radius:4px}
.mods2{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;color:var(--n700);line-height:1.9}.mods2 b{color:var(--pri);margin:0 10px 0 4px}
.mate{display:flex;gap:10px;align-items:center;padding:5px 0;font-size:13px}.mate .muted{font-size:12px}"""
    return page('팀 사무실 목업 — 에이전트 자리', team_scene(sheet), css)


def office_report() -> str:
    over = AGENTS[0]
    sheet = f'''<div class="shade"></div><aside class="sheet glass" style="width:640px"><span class="x">✕</span><h4>팀 리포트</h4>
<div class="dsec"><h5>누가 열린 일감을 쥐고 있나</h5><p style="font-size:13px;margin:0 0 10px"><b style="color:var(--err)">{short(over[0])}</b> 에 {open_of(over) * 100 // TOTAL_OPEN}% ({open_of(over)}건). 나눌 만한 동료: <b>world-3d-front</b> (열린 1 · 7일 완료 71)</p>{share_bar()}</div>
<div class="dsec"><h5>모듈 × 에이전트 (열린 일감)</h5>{heat()}</div>
<div class="dsec"><h5>에이전트</h5><div class="alist">{"".join(agent_row(a) for a in sorted(AGENTS, key=open_of, reverse=True))}</div></div>
<div class="dsec"><h5>관리자</h5><div class="mgrs" style="grid-template-columns:1fr">{"".join(manager(h) for h in HUMANS)}</div></div></aside>'''
    css = SCENE_CSS + """.sheet .heat{min-width:560px}.sheet .heat th.mn{background:transparent;position:static}.sheet a.arow{grid-template-columns:34px 1fr 110px;gap:2px 10px;padding:8px 10px}.sheet a.arow .ac2{grid-column:2/4;grid-row:2;font-size:12px}
.sheet a.arow .ac3{grid-column:3;grid-row:1}.sheet .ac4,.sheet .ac5{display:none}"""
    return page('팀 사무실 목업 — 팀 리포트', team_scene(sheet), css)


if __name__ == '__main__':
    for f in ('office-lobby.html',):
        (OUT / f).unlink(missing_ok=True)
    (OUT / 'office-village.html').write_text(village(), encoding='utf-8')
    (OUT / 'office.html').write_text(office(), encoding='utf-8')
    (OUT / 'office-agent.html').write_text(office_agent(), encoding='utf-8')
    (OUT / 'office-report.html').write_text(office_report(), encoding='utf-8')
    print('ok')
