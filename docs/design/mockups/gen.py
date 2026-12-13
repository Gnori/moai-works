"""WBS(간트) · 칸반 목업 HTML 을 만든다 — 일감 #1019 · #1020 (2026-12-11).

python3 -I docs/design/mockups/gen.py → 같은 폴더에 wbs.html · kanban.html.
보기 데이터는 지어낸 예다(실제 일감이 아니다). 색은 앱의 토큰(tokens.ts · skins.ts 기본 스킨)과 같게 적었다.
"""
import datetime as dt
import html
import pathlib

OUT = pathlib.Path(__file__).resolve().parent

CSS_BASE = """
:root{--n0:#FFFFFF;--n25:#FAFBFC;--n50:#F5F7FA;--n100:#EEF1F5;--n200:#E2E6EC;--n300:#CDD3DC;--n400:#9AA3B2;--n500:#6B7487;--n600:#4B5468;--n700:#353D4F;--n800:#212837;
--pri:#2B4FB6;--pri-l:#DCE6FB;--pri-d:#243F93;--ok:#13733A;--ok-l:#E5F6EC;--warn:#B45309;--warn-l:#FEF3E2;--err:#C42B2B;--err-l:#FDECEC;--info:#1D5FD6;--info-l:#E8F1FE;}
*{box-sizing:border-box}body{margin:0;font-family:'Pretendard Variable',Pretendard,-apple-system,'Apple SD Gothic Neo',sans-serif;color:var(--n800);background:var(--n50);font-size:14px}
.app{display:flex;min-height:100vh}
.side{width:260px;flex:none;background:#fff;border-right:1px solid var(--n200);padding:16px 12px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px;margin:4px 8px 16px}.logo i{width:30px;height:30px;border-radius:8px;background:var(--pri);display:inline-block}
.ws{border:1px solid var(--n200);border-radius:12px;padding:10px 12px;margin-bottom:18px;font-weight:700;font-size:13px}.ws small{display:block;color:var(--n500);font-weight:500}
.nav{font-size:14px;color:var(--n700)}.nav div{padding:9px 12px;border-radius:10px}.nav .on{background:var(--pri-l);color:var(--pri);font-weight:700}.nav h6{margin:14px 12px 6px;font-size:11px;color:var(--n500)}
.main{flex:1;min-width:0;padding:28px 36px}
.eyebrow{font-size:12px;color:var(--n500);font-weight:600}.h4{font-size:26px;font-weight:800;margin:4px 0 14px;display:flex;justify-content:space-between;align-items:center}
.btn{display:inline-flex;align-items:center;gap:6px;border-radius:10px;padding:7px 14px;font-weight:700;font-size:13px;border:1px solid var(--n300);background:#fff;color:var(--n700)}.btn.pri{background:var(--pri);border-color:var(--pri);color:#fff}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--n200);margin:6px 0 14px}.tab{padding:10px 18px;font-weight:700;color:var(--n500);border-bottom:2px solid transparent;font-size:14px}.tab.on{color:var(--pri);border-color:var(--pri)}
.bar-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
.field{border:1px solid var(--n300);background:#fff;border-radius:10px;padding:7px 12px;color:var(--n500);font-size:13px;min-width:120px}
.seg{display:inline-flex;border:1px solid var(--n300);border-radius:10px;overflow:hidden;background:#fff}.seg span{padding:6px 12px;font-size:13px;font-weight:700;color:var(--n600)}.seg .on{background:var(--pri-l);color:var(--pri)}
.sw{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--n600)}.sw i{width:30px;height:16px;border-radius:8px;background:var(--n300);position:relative}.sw i:after{content:'';position:absolute;left:2px;top:2px;width:12px;height:12px;border-radius:50%;background:#fff}
.chip{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;font-size:12px;font-weight:700;white-space:nowrap}
.st-NEW{background:var(--n100);color:var(--n600)}.st-IN_PROGRESS{background:var(--pri-l);color:var(--pri)}.st-TESTING{background:var(--info-l);color:var(--info)}.st-DONE{background:var(--ok-l);color:var(--ok)}.st-ON_HOLD{background:var(--n100);color:var(--n500)}.st-REVIEW{color:var(--info);border:1px solid var(--info)}
.av{width:24px;height:24px;border-radius:50%;display:inline-grid;place-items:center;font-size:11px;font-weight:800;color:#fff;flex:none}
.note{background:#fff;border:1px solid var(--n200);border-radius:14px;padding:14px 18px;margin-top:16px;font-size:13px;line-height:1.7;color:var(--n700)}.note b{color:var(--n800)}
.co{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#E8590C;color:#fff;font-size:11px;font-weight:800;flex:none}
.mock-tag{position:fixed;right:12px;bottom:12px;background:#E8590C;color:#fff;font-weight:800;font-size:12px;padding:6px 10px;border-radius:8px;z-index:50}
@media (max-width:600px){.side{display:none}.main{padding:16px 14px}.h4{font-size:21px}.hide-m{display:none!important}.tab{padding:10px 12px}}
"""

SIDEBAR = """<aside class="side"><div class="logo"><i></i>moai-works</div><div class="ws">워크스페이스 A<small>팀 워크스페이스</small></div>
<div class="nav"><div>홈</div><div>프로젝트</div><div>일감</div><div>공수 집계</div><div>멤버</div><h6>프로젝트</h6><div class="on">웹 서비스</div><div>모바일 앱</div><div>보안 점검</div></div></aside>"""

AV = {'김': '#2B4FB6', '이': '#0F6F66', '박': '#A8480C', '최': '#3B4559'}


def header(active: str) -> str:
    tabs = ''.join(f'<span class="tab{" on" if t == active else ""}">{t}</span>' for t in ('목록', 'WBS', '칸반'))
    return f"""<div class="eyebrow">워크스페이스 A · 프로젝트</div>
<div class="h4">웹 서비스 <span><span class="btn hide-m">설정</span> <span class="btn pri">+ 새 일감</span></span></div>
<div class="tabs">{tabs}</div>"""


# ── WBS ─────────────────────────────────────────────────────────────────
START = dt.date(2026, 12, 7)
DAYS = 28
TODAY = dt.date(2026, 12, 11)
DW = 30  # 하루 너비(px)
RH = 40  # 줄 높이

ROWS = [  # (번호, 제목, 상태, 깊이, 시작, 끝(완료 예정일), 기한만, 담당, 상위여부)
    (120, '로그인 개선', 'IN_PROGRESS', 0, None, None, None, '김', True),
    (121, '로그인 화면 설계', 'DONE', 1, 7, 9, None, '이', False),
    (122, 'API 토큰 갱신', 'IN_PROGRESS', 1, 9, 15, None, '김', False),
    (123, '화면 연결', 'NEW', 1, 15, 18, None, '박', False),
    (124, '시험: 로그인 흐름', 'NEW', 1, 18, 19, None, '박', False),
    (130, '알림 메일', 'TESTING', 0, None, None, None, '최', True),
    (131, '메일 틀', 'TESTING', 1, 10, 12, None, '최', False),
    (132, '보내기 큐', 'ON_HOLD', 1, 14, 17, None, '최', False),
    (140, '성능 측정', 'IN_PROGRESS', 0, 14, 22, None, '이', False),
    (141, '문서 정리', 'NEW', 0, None, None, None, '김', False),
    (150, '배포 준비', 'NEW', 0, None, None, 24, '김', False),
]
LINKS = [(121, 122, 'P'), (122, 123, 'P'), (123, 124, 'P'), (131, 132, 'P'), (140, 122, 'R')]
BAR = {'NEW': ('var(--n300)', 'var(--n700)'), 'IN_PROGRESS': ('var(--pri)', '#fff'), 'TESTING': ('var(--info)', '#fff'),
       'DONE': ('var(--ok)', '#fff'), 'ON_HOLD': ('repeating-linear-gradient(45deg,var(--n300) 0 6px,var(--n200) 6px 12px)', 'var(--n700)')}


def x_of(day: int) -> int:
    return (dt.date(2026, 12, day) - START).days * DW


def wbs() -> str:
    idx = {r[0]: i for i, r in enumerate(ROWS)}
    span = {}
    for i, r in enumerate(ROWS):
        if r[4]:
            span[r[0]] = (r[4], r[5])
    # 상위의 요약 막대 = 하위 범위
    for i, r in enumerate(ROWS):
        if r[8]:
            kids = [s for s in ROWS[i + 1:] if s[3] == 1][:4 if r[0] == 120 else 2]
            span[r[0]] = (min(k[4] for k in kids), max(k[5] for k in kids))
    W = DAYS * DW
    H = len(ROWS) * RH

    # 날짜 머리
    head_m, head_d, shade = [], [], []
    for d in range(DAYS):
        day = START + dt.timedelta(days=d)
        wk = day.weekday() >= 5
        if day.weekday() == 0:
            head_m.append(f'<div style="position:absolute;left:{d*DW}px;top:4px;font-size:11px;font-weight:700;color:var(--n500)">{day.month}월 {day.day}일 주</div>')
        col = 'var(--err)' if day == TODAY else ('var(--n400)' if wk else 'var(--n600)')
        head_d.append(f'<div style="position:absolute;left:{d*DW}px;top:24px;width:{DW}px;text-align:center;font-size:11px;font-weight:{800 if day == TODAY else 600};color:{col}">{day.day}</div>')
        if wk:
            shade.append(f'<div style="position:absolute;left:{d*DW}px;top:0;width:{DW}px;height:{H}px;background:var(--n50)"></div>')
    tx = (TODAY - START).days * DW + DW // 2

    left, bars = [], []
    for i, (no, title, st, depth, s, e, due, who, parent) in enumerate(ROWS):
        y = i * RH
        caret = '▾ ' if parent else ''
        drag_row = no == 141
        left.append(
            f'<div class="lrow{" dragging-row" if drag_row else ""}{" drop-target" if no == 130 else ""}" style="height:{RH}px">'
            f'<span class="grip">⋮⋮</span><span class="num">#{no}</span>'
            f'<span class="ttl" style="padding-left:{depth*18}px">{caret}{html.escape(title)}</span>'
            f'<span class="chip st-{st} hide-m">{ {"NEW":"등록","IN_PROGRESS":"진행","TESTING":"테스트","DONE":"완료","ON_HOLD":"보류"}[st] }</span>'
            f'<span class="av hide-m" style="background:{AV[who]}">{who}</span></div>')
        if parent:
            a, b = span[no]
            bars.append(f'<div class="sum" style="left:{x_of(a)}px;top:{y+15}px;width:{x_of(b+1)-x_of(a)}px"></div>')
        elif s:
            bg, fg = BAR[st]
            if no == 123:  # 끌고 있는 막대: 원래 자리 윤곽 + 옮긴 막대 + 알림
                bars.append(f'<div class="ghost" style="left:{x_of(s)}px;top:{y+8}px;width:{x_of(e+1)-x_of(s)}px"></div>')
                s2, e2 = s + 2, e + 2
                bars.append(f'<div class="bar lift" style="left:{x_of(s2)}px;top:{y+8}px;width:{x_of(e2+1)-x_of(s2)}px;background:{bg};color:{fg}">#{no}<i class="h l"></i><i class="h r"></i></div>')
                bars.append(f'<div class="tip" style="left:{x_of(e2+1)+40}px;top:{y+9}px">12-17 ~ 12-20 · 2일 뒤로</div>')
                bars.append(f'<span class="co" style="position:absolute;left:{x_of(e2+1)+14}px;top:{y+10}px">1</span>')
            else:
                bars.append(f'<div class="bar" style="left:{x_of(s)}px;top:{y+8}px;width:{x_of(e+1)-x_of(s)}px;background:{bg};color:{fg}">#{no}<i class="h l"></i><i class="h r"></i><i class="dot"></i></div>')
        elif due:
            bars.append(f'<div class="ms" style="left:{x_of(due)+DW//2-8}px;top:{y+12}px"></div>'
                        f'<div style="position:absolute;left:{x_of(due)+DW//2+14}px;top:{y+11}px;font-size:12px;color:var(--n500)">기한 12-24 · 시작일 · 완료 예정일 없음</div>')
        else:
            bars.append(f'<div class="nodate" style="left:{x_of(8)}px;top:{y+8}px">날짜 없음 — 빈 칸을 끌어 기간을 정한다</div>'
                        f'<span class="co" style="position:absolute;left:{x_of(7)+2}px;top:{y+10}px">5</span>')

    # 연결선
    svg = []
    for a, b, kind in LINKS:
        ra, rb = ROWS[idx[a]], ROWS[idx[b]]
        ya, yb = idx[a] * RH + RH // 2, idx[b] * RH + RH // 2
        if kind == 'P':
            ea = ra[5] + (2 if a == 123 else 0)
            sb = rb[4] + (2 if b == 123 else 0)
            x1, x2 = x_of(ea + 1), x_of(sb)
            mid = max(x1 + 8, x2 - 8)
            svg.append(f'<path d="M{x1} {ya} H{mid} V{yb} H{x2-2}" fill="none" stroke="var(--n600)" stroke-width="1.6" marker-end="url(#ar)"/>')
        else:
            x1 = x_of(ra[4]) + 6
            x2 = x_of(rb[4]) + 30
            svg.append(f'<path d="M{x1} {ya} C{x1-40} {ya}, {x2+40} {yb}, {x2} {yb}" fill="none" stroke="var(--n500)" stroke-width="1.4" stroke-dasharray="4 4"/>')
    # 끌어서 연결 걸기: #124 끝 점 → #140
    y124, y140 = idx[124] * RH + RH // 2, idx[140] * RH + RH // 2
    svg.append(f'<path d="M{x_of(20)+12} {y124} L{x_of(21)+10} {y140-4}" stroke="#E8590C" stroke-width="2" stroke-dasharray="5 4" fill="none"/>')
    svg.append(f'<circle cx="{x_of(21)+10}" cy="{y140-4}" r="5" fill="#E8590C"/>')
    links_svg = (f'<svg width="{W}" height="{H}" style="position:absolute;left:0;top:0;overflow:visible">'
                 '<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--n600)"/></marker></defs>'
                 + ''.join(svg) + '</svg>')
    menu = (f'<div class="menu" style="left:{x_of(23)+24}px;top:{idx[130]*RH-6}px"><div class="mh">#124 → #140 연결</div>'
            '<div class="mi on"><b>선행</b> — #124 를 먼저</div><div class="mi"><b>후행</b> — #140 을 먼저</div><div class="mi"><b>관련</b></div></div>'
            f'<span class="co" style="position:absolute;left:{x_of(23)-2}px;top:{idx[130]*RH}px">3</span>')
    del_hint = (f'<div class="tip" style="left:{x_of(11)+10}px;top:{idx[121]*RH+9}px;background:var(--n700)">화살표를 누르면 「연결 풀기」</div>'
                f'<span class="co" style="position:absolute;left:{x_of(10)+10}px;top:{idx[121]*RH+10}px">6</span>'
                f'<span class="co" style="position:absolute;left:{x_of(20)+6}px;top:{idx[120]*RH+10}px">2</span>')

    css = CSS_BASE + f"""
.wbs{{display:flex;background:#fff;border:1px solid var(--n200);border-radius:14px;overflow:hidden}}
.lp{{width:380px;flex:none;border-right:1px solid var(--n200)}}
.lhead,.thead{{height:44px;border-bottom:1px solid var(--n200);background:var(--n25);font-size:12px;font-weight:700;color:var(--n500)}}
.lhead{{display:flex;align-items:center;padding:0 12px;gap:10px}}
.lrow{{display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--n100);font-size:13px;position:relative;background:#fff}}
.grip{{color:var(--n300);cursor:grab;letter-spacing:-2px;font-size:12px}}.num{{font-family:'JetBrains Mono',monospace;color:var(--n500);font-size:12px;width:38px}}
.ttl{{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}}
.dragging-row{{opacity:.45}}.drop-target{{outline:2px solid #E8590C;outline-offset:-2px;background:#FFF4EC}}
.drop-badge{{position:absolute;left:250px;top:-14px;background:#E8590C;color:#fff;font-size:11px;font-weight:800;padding:3px 8px;border-radius:6px;z-index:5}}
.flyrow{{position:absolute;left:60px;width:300px;height:34px;background:#fff;border:1px solid var(--n300);border-radius:8px;box-shadow:0 10px 24px rgba(18,23,34,.18);display:flex;align-items:center;gap:8px;padding:0 10px;font-size:13px;font-weight:600;transform:rotate(-1.5deg);z-index:6}}
.tl{{flex:1;overflow-x:auto}}.tin{{position:relative;width:{W}px}}
.thead{{position:relative}}.grid{{position:relative;height:{H}px;background-image:linear-gradient(var(--n100) 1px,transparent 1px);background-size:100% {RH}px;background-position:0 {RH-1}px}}
.today{{position:absolute;left:{tx}px;top:0;width:2px;height:{H}px;background:var(--err);opacity:.75}}
.bar{{position:absolute;height:24px;border-radius:7px;font-size:11px;font-weight:800;display:flex;align-items:center;padding:0 9px;font-family:'JetBrains Mono',monospace;cursor:grab}}
.bar .h{{position:absolute;top:4px;width:4px;height:16px;border-radius:2px;background:rgba(255,255,255,.65)}}.bar .h.l{{left:3px}}.bar .h.r{{right:3px}}
.bar .dot{{position:absolute;right:-12px;top:7px;width:10px;height:10px;border-radius:50%;border:2px solid var(--n500);background:#fff}}
.lift{{box-shadow:0 8px 18px rgba(43,79,182,.35);transform:translateY(-2px);outline:2px solid #E8590C}}
.ghost{{position:absolute;height:24px;border-radius:7px;border:2px dashed var(--n400)}}
.sum{{position:absolute;height:10px;background:var(--n700);border-radius:2px}}.sum:before,.sum:after{{content:'';position:absolute;top:6px;border:6px solid transparent;border-top-color:var(--n700)}}.sum:before{{left:-1px;border-left-color:var(--n700)}}.sum:after{{right:-1px;border-right-color:var(--n700)}}
.ms{{position:absolute;width:16px;height:16px;background:var(--warn);transform:rotate(45deg);border-radius:3px}}
.nodate{{position:absolute;height:24px;border:1.5px dashed var(--n400);border-radius:7px;padding:0 10px;display:flex;align-items:center;font-size:12px;color:var(--n500);white-space:nowrap}}
.tip{{position:absolute;background:var(--n800);color:#fff;font-size:12px;font-weight:700;padding:4px 9px;border-radius:7px;white-space:nowrap;z-index:5}}
.menu{{position:absolute;width:210px;background:#fff;border:1px solid var(--n200);border-radius:12px;box-shadow:0 14px 32px rgba(18,23,34,.18);padding:6px;z-index:7;font-size:13px}}
.mh{{font-size:11px;font-weight:800;color:var(--n500);padding:6px 10px}}.mi{{padding:8px 10px;border-radius:8px}}.mi.on{{background:var(--pri-l);color:var(--pri)}}
.legend{{display:flex;flex-wrap:wrap;gap:16px;align-items:center;font-size:12px;color:var(--n600);margin:0 0 10px}}.legend span{{display:inline-flex;align-items:center;gap:6px}}
@media (max-width:600px){{.lp{{width:150px}}.lrow{{padding:0 8px;gap:6px}}.num{{width:34px}}.grip{{display:none}}.lhead span+span{{display:none}}.flyrow,.menu,.tip,.co,.drop-badge{{display:none}}}}
"""
    tl = (f'<div class="tl"><div class="tin"><div class="thead">{"".join(head_m)}{"".join(head_d)}</div>'
          f'<div class="grid">{"".join(shade)}<div class="today"></div>{links_svg}{"".join(bars)}{menu}{del_hint}</div></div></div>')
    i130 = idx[130]
    fly = (f'<div class="flyrow" style="top:{44 + i130*RH + 18}px"><span class="num">#141</span>문서 정리</div>'
           f'<div class="drop-badge" style="top:{44 + i130*RH - 12}px">#130 의 하위로</div>'
           f'<span class="co" style="position:absolute;left:4px;top:{44 + i130*RH + 10}px;z-index:7">4</span>')
    body = f"""{header('WBS')}
<div class="bar-tools"><span class="field">제목 · #번호로 찾기</span><span class="seg"><span class="on">일</span><span>주</span><span>월</span></span>
<span class="btn">오늘</span><span class="sw"><i></i>닫힌 일감도</span><span class="sw hide-m"><i></i>하위 접기</span></div>
<div class="legend hide-m"><span><svg width="34" height="10"><path d="M0 5H26" stroke="#4B5468" stroke-width="1.6"/><path d="M26 1L34 5L26 9z" fill="#4B5468"/></svg>선행 → 후행</span>
<span><svg width="34" height="10"><path d="M0 5H34" stroke="#6B7487" stroke-width="1.4" stroke-dasharray="4 4"/></svg>관련</span>
<span><i style="width:28px;height:8px;background:var(--n700);display:inline-block;border-radius:2px"></i>상위 일감(하위 기간)</span>
<span><i style="width:12px;height:12px;background:var(--warn);display:inline-block;transform:rotate(45deg);border-radius:2px"></i>완료 기한만 있음</span>
<span><i style="width:2px;height:14px;background:var(--err);display:inline-block"></i>오늘</span></div>
<div class="wbs" style="position:relative"><div class="lp"><div class="lhead"><span>#</span><span>제목 · 상태 · 담당</span></div>{''.join(left)}</div>{tl}{fly}</div>
<div class="note hide-m"><b>끌어서 하는 일</b> (주황 번호는 목업에서 그 동작을 보인 곳)<br>
<span class="co">1</span> 막대 가운데를 끌면 시작일 · 완료 예정일이 함께 옮겨진다(하루 단위, 놓으면 저장). 양 끝의 손잡이를 끌면 한쪽 날짜만 바뀐다.<br>
<span class="co">2</span> 상위 일감의 검은 막대는 하위 기간을 보인다 — 끌지 않는다.<br>
<span class="co">3</span> 막대 오른쪽 끝의 점을 다른 막대로 끌어 놓으면 연결 메뉴: 선행(끈 일감이 먼저) · 후행(놓은 일감이 먼저) · 관련.<br>
<span class="co">4</span> 왼쪽 줄의 ⋮⋮ 를 다른 줄 위에 놓으면 그 일감의 하위가 된다. 줄 사이(맨 위)에 놓으면 최상위로.<br>
<span class="co">5</span> 날짜가 없는 일감은 빈 칸을 끌어 기간을 정한다. 완료 기한만 있으면 ◆ 로 보인다.<br>
<span class="co">6</span> 화살표 · 점선을 누르면 「연결 풀기」. 고칠 권한이 없는 일감은 끌 수 없다(손잡이 · 점이 없다).<br>
390px: 왼쪽은 번호 · 제목만 남고 날짜 축은 가로로 민다. 손가락은 길게 눌러 끈다.</div>"""
    return f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WBS 목업</title><style>{css}</style></head><body><div class="app">{SIDEBAR}<main class="main">{body}</main></div><div class="mock-tag">목업</div></body></html>'


# ── 칸반 ────────────────────────────────────────────────────────────────
COLS = [('NEW', '등록'), ('REQUIREMENT_REVIEW', '요구사항 확인요청'), ('REQUIREMENT_CONFIRMED', '요구사항 확인완료'), ('IN_PROGRESS', '진행'),
        ('TESTING', '테스트'), ('REVIEW', '확인요청'), ('CONFIRMED', '확인완료'), ('ON_HOLD', '보류')]
CARDS = {  # 번호, 유형, 우선, 제목, 기한, 지남, 모듈, 하위, 시간, 세션, 담당
    'NEW': [(123, '새기능', 'NORMAL', '화면 연결 — 로그인 후 원래 보던 곳으로', '12-18', False, ['web'], 0, '0 / 3h', None, '박'),
            (141, '작업', 'LOW', '문서 정리', None, False, ['docs'], 0, None, None, '김'),
            (150, '작업', 'HIGH', '배포 준비 — 인증서 · 환경 값 확인', '12-24', False, ['infra'], 2, None, None, '김')],
    'IN_PROGRESS': [(122, '새기능', 'URGENT', 'API 토큰 갱신 — 만료 5분 전에 미리 바꾸기', '12-10', True, ['api'], 0, '3.5 / 4h', 'moai-works', '김'),
                    (140, '기술조사', 'NORMAL', '성능 측정 — 목록 1만 건에서 첫 화면 시간', '12-22', False, ['api', 'web'], 3, '1.2 / 6h', None, '이'),
                    (120, '새기능', 'HIGH', '로그인 개선', '12-19', False, ['web', 'api'], 4, '6.1 / 12h', None, '김')],
    'TESTING': [(131, '새기능', 'NORMAL', '메일 틀 — 알림 종류별 제목 · 본문', '12-12', False, ['api'], 0, '2 / 2h', 'moai-works', '최')],
    'REVIEW': [(118, '버그', 'HIGH', '목록에서 기한 지난 일감이 빨갛게 안 보임', '12-11', False, ['web'], 0, '0.8 / 1h', None, '박')],
    'ON_HOLD': [(132, '새기능', 'NORMAL', '보내기 큐 — 메일 서버 결정 기다림', '12-17', False, ['infra'], 0, '0.5 / 5h', None, '최')],
}
TYPE_C = {'새기능': ('var(--pri-l)', 'var(--pri)'), '버그': ('var(--err-l)', 'var(--err)'), '기술조사': ('var(--info-l)', 'var(--info)'), '작업': ('var(--n100)', 'var(--n600)')}
PRI = {'URGENT': ('긴급', 'var(--err)'), 'HIGH': ('높음', 'var(--warn)'), 'NORMAL': ('보통', 'var(--n500)'), 'LOW': ('낮음', 'var(--n400)')}


def card(c, size, extra=''):
    no, typ, pri, title, due, over, mods, kids, hrs, sess, who = c
    pmark = f'<span class="pdot" style="background:{PRI[pri][1]}" title="{PRI[pri][0]}"></span>' if pri in ('URGENT', 'HIGH') else ''
    if size == 'simple':
        return (f'<div class="card s {extra}"><div class="row1">{pmark}<span class="num">#{no}</span><span class="t1">{html.escape(title.split(" — ")[0])}</span>'
                f'<span class="av" style="background:{AV[who]}">{who}</span></div></div>')
    tb, tf = TYPE_C[typ]
    dueh = f'<span class="due{" over" if over else ""}">기한 {due}{" 지남" if over else ""}</span>' if due else ''
    modh = ''.join(f'<span class="mod">{m}</span>' for m in mods)
    meta = []
    if kids:
        meta.append(f'하위 {kids}')
    if hrs:
        meta.append(hrs)
    sessh = f'<span class="sess">🤖 {sess}</span>' if sess else ''
    return (f'<div class="card d {extra}"><div class="row1"><span class="chip" style="background:{tb};color:{tf}">{typ}</span>'
            f'<span class="pri" style="color:{PRI[pri][1]}">{PRI[pri][0]}</span><span class="num" style="margin-left:auto">#{no}</span></div>'
            f'<div class="t2">{html.escape(title)}</div><div class="row2">{dueh}{modh}</div>'
            f'<div class="row3"><span>{" · ".join(meta)}</span>{sessh}<span class="av" style="background:{AV[who]};margin-left:auto">{who}</span></div></div>')


def kanban(size: str, dialog: bool = False) -> str:
    cols = []
    for key, label in COLS:
        cs = CARDS.get(key, [])
        if not cs:
            cols.append(f'<div class="col empty" data-k="{key}"><div class="vlabel">{label} <b>0</b></div></div>')
            continue
        inner = []
        for c in cs:
            extra = 'dragging-src' if c[0] == 140 else ''
            inner.append(card(c, size, extra))
        if key == 'TESTING':
            inner.append(f'<div class="ph" style="height:{150 if size == "detail" else 44}px">여기에 놓으면 「테스트」로</div>')
        cols.append(f'<div class="col{" over" if key == "TESTING" else ""}"><div class="ch"><span class="chip st-{key if key in ("NEW","IN_PROGRESS","TESTING","ON_HOLD","REVIEW") else "NEW"}">{label}</span><b>{len(cs)}</b></div>{"".join(inner)}</div>')
    fly = card(CARDS['IN_PROGRESS'][1], size, 'fly')
    TX = 250 * 2 + 44 * 2 + 12 * 4  # 테스트 열의 왼쪽
    css = CSS_BASE + """
.board{display:flex;gap:12px;align-items:flex-start;overflow-x:auto;padding-bottom:10px;position:relative}
.col{width:250px;flex:none;background:var(--n100);border-radius:14px;padding:10px;min-height:420px}
.col.over{outline:2px solid #E8590C;background:#FFF4EC}
.col.empty{width:44px;padding:10px 0;display:flex;justify-content:center}
.vlabel{writing-mode:vertical-rl;font-size:12px;font-weight:700;color:var(--n500);letter-spacing:1px}.vlabel b{color:var(--n400)}
.ch{display:flex;align-items:center;gap:8px;margin:2px 4px 10px;font-size:12px}.ch b{color:var(--n500)}
.card{background:#fff;border:1px solid var(--n200);border-radius:10px;margin-bottom:8px;cursor:grab}
.card.s{padding:9px 10px}.card.d{padding:11px 12px}
.row1{display:flex;align-items:center;gap:7px}.num{font-family:'JetBrains Mono',monospace;color:var(--n500);font-size:12px;flex:none}
.t1{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;font-size:13px}
.pdot{width:8px;height:8px;border-radius:50%;flex:none}
.pri{font-size:12px;font-weight:700}
.t2{font-weight:700;font-size:14px;line-height:1.45;margin:8px 0 8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.row2{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.due{font-size:12px;color:var(--n600);font-weight:600}.due.over{color:var(--err);font-weight:800}
.mod{font-size:11px;font-weight:700;color:var(--n600);border:1px solid var(--n300);border-radius:5px;padding:1px 6px}
.row3{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--n500)}.sess{font-size:11px;background:var(--n100);border-radius:5px;padding:2px 6px;color:var(--n600)}
.dragging-src{opacity:.35;border-style:dashed}
.fly{position:absolute;width:262px;box-shadow:0 18px 36px rgba(18,23,34,.22);transform:rotate(2.5deg);outline:2px solid #E8590C;z-index:5}
.ph{border:2px dashed #E8590C;border-radius:10px;height:44px;display:grid;place-items:center;color:#C2410C;font-size:12px;font-weight:700}
.dim{position:fixed;inset:0;background:rgba(12,16,24,.42);z-index:7}.dlg{position:fixed;width:330px;background:#fff;border-radius:14px;box-shadow:0 22px 48px rgba(18,23,34,.25);padding:18px;z-index:8;font-size:13px}
.dlg h5{margin:0 0 6px;font-size:16px}.dlg .ta{border:1px solid var(--n300);border-radius:10px;height:64px;margin:10px 0;padding:8px;color:var(--n400)}
.dlg .acts{display:flex;justify-content:flex-end;gap:8px}
@media (max-width:600px){.col{width:82vw;scroll-snap-align:start}.board{scroll-snap-type:x mandatory}.fly,.dlg,.co{display:none}.col.empty{display:none}}
"""
    seg = f'<span class="seg"><span class="{"on" if size == "simple" else ""}">간단</span><span class="{"on" if size == "detail" else ""}">상세</span></span>'
    dlg = ('<div class="dim"></div><div class="dlg" style="left:50%;top:180px;transform:translateX(-50%)"><h5>「보류」로 옮기기</h5><div style="color:var(--n500)">#141 문서 정리 — 보류 · 취소 · 확인요청은 까닭이 필요합니다.</div>'
           '<div class="ta">까닭</div><div class="acts"><span class="btn">취소</span><span class="btn pri">옮기기</span></div></div>'
           '') if dialog else ''
    body = f"""{header('칸반')}
<div class="bar-tools"><span class="field">제목 · #번호로 찾기</span><span class="field hide-m">유형</span><span class="field hide-m">담당자</span><span class="field hide-m">모듈</span>
<span style="flex:1"></span><span style="font-size:12px;color:var(--n500);font-weight:700">카드</span>{seg}<span class="sw"><i></i>닫힌 상태도</span></div>
<div class="board">{"".join(cols)}{'' if dialog else f'<div style="position:absolute;left:{TX+18}px;top:{(198 if size == "detail" else 92)}px">{fly}</div>'}
<span class="co" style="position:absolute;left:{TX-8}px;top:{(206 if size == "detail" else 98)}px">1</span>
<span class="co" style="position:absolute;left:{250+12+10}px;top:2px">2</span></div>{dlg}
<div class="note hide-m"><b>끌어서 하는 일</b> (주황 번호는 목업에서 그 동작을 보인 곳)<br>
<span class="co">1</span> 카드를 다른 열에 놓으면 그 상태로 바뀐다(놓을 열이 주황으로 보이고, 놓으면 저장 · 부딪히면 알림). 열 안 순서는 우선순위 → 번호.<br>
<span class="co">2</span> 비어 있는 열은 좁게 접혀 세로 글자로 보인다 — 그래도 카드를 놓을 수 있다. 닫힌 상태(완료 · 종료 · 취소)는 「닫힌 상태도」를 켜면 보인다.<br>
<span class="co">3</span> 보류 · 취소 · 확인요청으로 놓으면 까닭 창. 확인완료 두 열은 관리자만 — 아니면 놓을 수 없게 흐리게 보인다(판정은 서버).<br>
카드 크기: <b>간단</b> = 우선순위 점(긴급 · 높음) · 번호 · 제목 한 줄 · 담당자 / <b>상세</b> = 유형 · 우선순위 · 번호 · 제목 두 줄 · 기한(지나면 빨강) · 모듈 · 하위 수 · 작업 시간 · 에이전트 세션 · 담당자. 고른 크기는 주소와 내 설정에 남는다.<br>
390px: 열 하나가 화면을 거의 채우고 옆으로 넘긴다. 손가락은 길게 눌러 끈다.</div>"""
    return f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>칸반 목업 — {size}</title><style>{css}</style></head><body><div class="app">{SIDEBAR}<main class="main">{body}</main></div><div class="mock-tag">목업</div></body></html>'


if __name__ == '__main__':  # gen_office.py 가 CSS_BASE · SIDEBAR 를 가져다 쓴다
    (OUT / 'wbs.html').write_text(wbs(), encoding='utf-8')
    (OUT / 'kanban-simple.html').write_text(kanban('simple'), encoding='utf-8')
    (OUT / 'kanban-detail.html').write_text(kanban('detail'), encoding='utf-8')
    (OUT / 'kanban-reason.html').write_text(kanban('simple', dialog=True), encoding='utf-8')
    print('ok')
