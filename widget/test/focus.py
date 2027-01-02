#!/usr/bin/env python3
"""한 가지에 집중하는 위젯 셋(신호 · 옵션·경제 · 실적 캘린더).  python3 focus.py <저장소> <시험판.apk> <결과 폴더> [--part=1|2|3]
  1 = 신호 · 옵션·경제   2 = 실적 캘린더 · 앱에서 붙이기   3 = 나라별 적중률 칸.  크기마다 글자가 눌리지 않는지, 값이 저장된 것과 같은지, 목록을 끝까지 밀면 모두 나오는지, 눌렀을 때 맞는 곳으로 가는지 본다."""
import copy, datetime as D, os, re, subprocess, sys, time
PART = next((a[7:] for a in sys.argv if a.startswith('--part=')), '12')
__file__ = __file__.replace('focus.py', 'full.py')   # full.py가 자기 자리에서 drive.py를 찾는다
src = open(__file__, encoding='utf8').read().split('def slack(tag)')[0]
exec(compile(src, 'full.py', 'exec'))
raw = lambda: (lambda x: x[x.index('<?xml'):])(sh(f'run-as {PK} cat shared_prefs/w.xml'))
mine = lambda: [x for x in ui() if x['p'] == PK]
texts = lambda us: ' | '.join(x['t'].replace('\n', ' ') for x in us if x['t'])


def fake(base, f, tags=None):
    r = ET.fromstring(base)
    n = next(n for n in r.iter('string') if n.get('name') == 'snap')
    z = json.loads(n.text)
    f(z)
    n.text = json.dumps(z, ensure_ascii=False)
    if tags is not None:
        next(n for n in r.iter('string') if n.get('name') == 'tags').text = tags
    put("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" + ET.tostring(r, encoding='unicode'))
    return z


def flat(tag, us=None):
    """눌려 잘린 글자 — 목록에서 반쯤 걸친 줄은 뺀다"""
    us = us or mine()
    g = next((x['b'] for x in us if x['id'] == 'list'), [0, -9, 0, -9])
    x = [(x['t'][:18], round((x['b'][3] - x['b'][1]) / DP, 1)) for x in us if x['t'] and ((x['b'][3] - x['b'][1]) / DP < 9.5 or x['b'][2] <= x['b'][0]) and abs(x['b'][3] - g[3]) > 3 and abs(x['b'][1] - g[1]) > 3]
    ok(tag + ' · 잘린 글자 없음', bool(us) and not x, x[:4])
    return us


def blank(tag, ids, most=46):
    """칸 안에 두 줄 넘게 빈 자리가 남지 않는지"""
    us, o = mine(), {}
    for k in ids:
        g = next((x['b'] for x in us if x['id'] == k), None)
        inn = [x['b'] for x in us if g and x['t'] and x['b'][0] >= g[0] and x['b'][2] <= g[2] and x['b'][1] >= g[1] and x['b'][3] <= g[3]]
        o[k] = round((g[3] - g[1] - (max(b[3] for b in inn) - min(b[1] for b in inn))) / DP) if inn else 999
    print('BLANK', tag, o, flush=True)
    ok(tag + ' · 빈 자리', max(o.values()) <= most, o)


def scroll(pick, n=24):
    """목록을 끝까지 밀며 pick이 고른 글자를 차례로 모은다. 고른 글자가 없는 줄만 이어져도 목록이 움직이는 동안은 계속 민다"""
    seen, same, rows = [], 0, set()
    for _ in range(n):
        us = mine()
        a = [x for x in pick(us) if x not in seen]
        seen += a
        now = {(x['id'], x['t']) for x in us if x['t']}
        same = 0 if now - rows else same + 1
        rows |= now
        g = next((x['b'] for x in us if x['id'] == 'list'), None)
        if same >= 2 or not g:
            break
        x, h = (g[0] + g[2]) // 2, g[3] - g[1]
        sh(f'input swipe {x} {g[3] - h // 8} {x} {g[1] + h // 5} 700')
        time.sleep(.8)
    return seen


fold(True)
# ── 처음 받기
kind = '5,380,430,0' if PART == '2' else '1,380,430,0'
s0 = nlog()
board(kind)
p = wait(lambda: (lambda x: x if x.get('snap') else None)(prefs()), 120)
ok('첫 자료 받음', bool(p))
if not p:
    print(sh('logcat -d -t 400 | grep -iE "jigeumini|chromium|AndroidRuntime" | tail -60'))
    sys.exit(1)
S = json.loads(p['snap'])
ok('신호·실적 위젯은 옵션·경제를 받지 않음', not S.get('eco') and net(s0)[2] == 5, net(s0))
time.sleep(1.5)
name = lambda us: [x['t'] for x in us if x['id'] in ('sn1', 'sn2')]


def won_table():
    """원화를 위젯과 따로 계산한다: 저장소의 가격 × 그 가격 날짜의 고시환율(없으면 직전 고시일)"""
    fx, sig = (json.load(open(os.path.join(sys.argv[1], f), encoding='utf8')) for f in ('backtest/fx.json', 'signals.json'))
    d, by = D.date.fromisoformat(fx['start']), {}
    for v in fx['v']:
        by[d] = v
        d += D.timedelta(3 if d.weekday() == 4 else 1)
    out = {}
    for q in [x for v in sig.values() if isinstance(v, list) for x in v if isinstance(x, dict) and x.get('ticker')]:
        if q.get('price') and q.get('last_date') and not q['ticker'].endswith(('.KS', '.KQ')):
            d = D.date.fromisoformat(q['last_date'])
            while not by.get(d):
                d -= D.timedelta(1)
            out[q['ticker']] = f"{int(q['price'] * by[d] + .5):,}원"
    return out


WON = won_table()
US = [s for s in S['st'] if s['p'].startswith('$')]
ok('원화 = 가격 × 그 날짜 환율', bool(US) and all(s['w'] == WON.get(s['t']) for s in US), [(s['t'], s.get('w'), WON.get(s['t'])) for s in US if s['w'] != WON.get(s['t'])][:3])
ok('한국 종목에는 원화를 더 붙이지 않음', all(not s.get('w') for s in S['st'] if not s['p'].startswith('$')))
many = lambda z: z.update(st=(lambda o: o[::-1])([dict(z['st'][0], t=f'{"GSMB"[ORDER.index(g)]}{chr(65 + i)}{"XYZ"[i % 3]}', n=f'{"GSMB"[ORDER.index(g)]}{chr(65 + i)}{"XYZ"[i % 3]} 홀딩스', k=g) for g, m in (('gold', 4), ('strict', 7), ('multi', 16), ('strong', 21)) for i in range(m)]), n=dict(gold=4, strict=7, multi=16, strong=21, all=48))

if '1' in PART:
    FULL_NAME = {'gold': '황금신호', 'strict': '기회신호', 'multi': '정밀신호', 'strong': '매수신호'}

    def every(tag, Z):
        got = scroll(name)
        want = [s['n'] for g in ORDER for s in Z['st'] if s['k'] == g]
        ok(tag + ' · 끝까지 밀면 모든 종목이 등급 순서로', got == want, f'{len(got)}/{len(want)} ' + str([x for x in want if x not in got][:4]))

    # ── 1. 신호 집중
    for i, b in enumerate(['1,380,430,0', '1,336,300,0', '1,380,690,0', '1,300,200,0']):
        board(b)
        us = flat(b)
        T = texts(us)
        ok(b + ' · 신호만', f"신호 {len(S['st'])}종목" in T and not any(w in T for w in ('로봇', '관찰', '뉴스', '주도')), T[:160])
        shot(f'41-sig-{i + 1}')
        if i in (0, 3):
            every(b, S)
            board(b)
            got = scroll(lambda us: [x['t'] for x in us if x['id'] in ('sw1', 'sw2')])
            want = [s['w'] for g in ORDER for s in S['st'] if s['k'] == g and s['w']]
            ok(b + ' · 화면의 원화가 저장된 값과 같음', got == want, f'{len(got)}/{len(want)} {got[:3]}')
    have = [FULL_NAME[g] for g in ORDER if any(s['k'] == g for s in S['st'])]
    board('1,380,690,0')
    ok('신호 집중 · 묶음 제목 순서', [x['t'] for x in mine() if x['id'] == 'sc_n'] == have[:len([x for x in mine() if x['id'] == 'sc_n'])], have)
    base = raw()
    Z = fake(base, many)
    board('1,380,430,0')
    wait(lambda: find('GAX', ui()), 30)
    every('신호 48종목', Z)
    shot('41-sig-many')

    def nil(z):
        z['st'] = []
        z['n'] = {**{g: 0 for g in ORDER}, 'all': 0}
    fake(base, nil)
    board('1,380,430,0')
    ok('신호가 없으면 없다고 적음', bool(wait(lambda: find('지금 켜진 신호가 없어요', ui()), 30)))
    put(base)
    open(OVER + '/DOWN', 'w').close()
    board('1,380,430,0')
    a = prefs()
    tap(again(ui()))
    q = wait(lambda: (lambda x: x if x.get('fail', 0) > x.get('ok', 0) else None)(prefs()), 60)
    time.sleep(1.5)
    ok('신호 집중 · 못 받으면 이전 자료 표시', bool(q) and bool(find('이전 자료', ui())) and bool(name(mine())))
    shot('41-sig-old')
    os.remove(OVER + '/DOWN')
    tap(again(ui()))
    wait(lambda: (lambda x: x if x.get('ok', 0) > x.get('fail', 0) else None)(prefs()), 90)

    # ── 2. 옵션·경제 집중 — 처음 붙이면 스스로 받는다
    board('3,380,520,0')
    p = wait(lambda: (lambda x: x if (json.loads(x['snap']) if x.get('snap') else {}).get('eco') else None)(prefs()), 120)
    ok('옵션·경제 위젯을 붙이면 요약을 받음', bool(p))
    if not p:
        shot('42-fail')
        print('PREFS', {k: str(v)[:160] for k, v in prefs().items()})
        sys.exit(1)
    E = json.loads(p['snap'])['eco']
    news = {x[0] for x in E['nw']['g'] + E['nw']['m']}
    time.sleep(2)

    def eco(b, i, all_news=True):
        board(b)
        us = flat(b)
        T = texts(us)
        ok(b + ' · 요약 문장·국면', E['h'][0] in T and E['rg'] in T)
        v = [(x['t']) for x in us if x['id'] in ('gv', 'gu')]
        ok(b + ' · 게이지 네 개', v == [y for g in E['g'] for y in (str(g['v']), g['s'])], v)
        n = {x['t'] for x in us if x['id'] == 'nn'}
        ok(b + ' · 뉴스 보도량', n == news if all_news else bool(n) and n <= news, n)
        ok(b + ' · 신호·로봇은 없음', not any(w in T for w in ('종목', '로봇', '신호')), T[:120])
        shot(f'42-eco-{i}')
        print('PARTS', b, [k for k in ('ec_p', 'obs', 'opw', 'fx') if any(x['id'] == k for x in us)], flush=True)

    for i, (b, a) in enumerate([('3,380,520,0', 1), ('3,350,420,0', 0), ('3,380,690,0', 1), ('3,336,300,0', 0)]):
        eco(b, i + 1, a)
        if i != 3:
            blank(b, ['eco', 'nw'])
    base = raw()
    fake(base, lambda z: z.pop('eco'))
    board('3,380,520,0')
    ok('요약을 못 받았으면 그렇게 적음', bool(find('옵션·경제 요약을', ui())))
    shot('42-eco-none')
    Z = fake(base, lambda z: (z.update(ecoOld=True), z['eco'].update(nw=None)))
    board('3,380,520,0')
    wait(lambda: find('이전 자료', ui()), 30)
    us = flat('뉴스를 못 받은 날')
    ok('오래된 요약 · 못 받은 뉴스를 그대로 적음', '이전 자료' in texts(us) and '뉴스 보도량을 아직 받지 못했어요' in texts(us))
    put(base)
    sh('cmd uimode night yes')
    time.sleep(4)
    board('3,380,600,0')
    flat('옵션·경제 다크')
    shot('43-eco-dark')
    board('1,380,600,0')
    flat('신호 다크')
    shot('43-sig-dark')
    sh('cmd uimode night no')
    time.sleep(2)

    # ── 3. 펼친 화면
    ok('펼친 화면으로 바뀜', fold(False))
    for i, b in enumerate(['3,650,480,0', '3,650,690,0', '3,650,360,0']):
        eco(b, f'open-{i + 1}', i < 2)
        if i < 2:
            blank(b, ['eco', 'obs', 'nw'], 90)
    board('1,650,480,0')
    flat('신호 펼침')
    shot('41-sig-open')
    every('신호 펼침', S)
    fold(True)

    # ── 4. 눌러서 이동
    go('sig-stock', lambda u: next((x for x in u if x['id'] == 'sn1'), None), [S['st'][0]['n']], '1,380,430,0', 90)
    go('sig-head', lambda u: next((x for x in u if x['id'] == 'big'), None), ['시그널 브리핑'], '1,380,430,0')
    go('eco-gauge', lambda u: next((x for x in u if x['id'] == 'gv'), None), ['오늘의 시장 브리핑', E['h'][0]], '3,380,520,0', 90)

if '3' in PART:
    # ── 나라별 적중률(신호 집중) — 처음은 미국, 위젯에서 한국으로 바꾸고, 사이트 자료와 같은 숫자인지
    HJ = json.load(open(os.path.join(sys.argv[1], 'backtest/hit-rates.json'), encoding='utf8'))
    rate = lambda l: [f"{HJ['c'][l]['s'][g]['5'][1]:.1f}%" for g in ORDER]
    def seen(us=None):
        us = us or mine()
        v = [x['t'] for x in us if x['id'] in ('v1', 'v2', 'v3', 'v4')]
        unit = any(x['id'] == 'hl_t' and x['t'].endswith('%') for x in us)   # 좁은 칸은 % 기호가 이름표에 있다
        return [t + '%' if unit and not t.endswith('%') else t for t in v]
    chip = lambda l: next((x for x in mine() if x['id'] == ('hl_k' if l == 'kr' else 'hl_u')), None)
    picked = lambda l: '보고 있어요' in ((chip(l) or {}).get('d') or '')
    ok('적중률을 받음', [[a for a, _ in S['hr'][l]['s']] for l in ('us', 'kr')] == [[HJ['c'][l]['s'][g]['5'][1] for g in ORDER] for l in ('us', 'kr')], S.get('hr'))
    for i, b in enumerate(['1,380,430,0', '1,336,430,0', '1,380,690,0', '1,300,380,0', '1,255,400,0']):
        board(b)
        us = flat(b)
        ok(b + ' · 처음은 미국 기준', seen(us) == rate('us') and picked('us'), seen(us))
        v = [u for u in us if u['id'] in ('v1', 'v2', 'v3', 'v4')]
        ok(b + ' · 숫자 사이가 5dp 넘게 떨어짐', all(n['b'][0] - m['b'][2] >= 5 * 2.625 for m, n in zip(v, v[1:])), [(u['t'], u['b'][0], u['b'][2]) for u in v])
        ok(b + ' · 종목 목록도 보임', len(name(us)) >= 2, name(us))
        shot(f'46-hit-{i + 1}')
    for b in ('1,336,300,0', '1,300,200,0'):
        board(b)
        ok(b + ' · 낮은 위젯은 종목만(적중률 칸 없음)', not seen() and bool(name(mine())))
    board('1,380,430,0')
    wait(lambda: chip('kr'), 30)
    tap(chip('kr'))
    wait(lambda: seen() == rate('kr'), 20)
    ok('한국을 누르면 한국 기준', seen() == rate('kr') and picked('kr') and not picked('us'), seen())
    shot('46-hit-kr')
    tap(again(ui()))
    time.sleep(3)
    wait(lambda: prefs().get('ok', 0) > prefs().get('busy', 0), 90)
    time.sleep(2)
    ok('새로 받아도 고른 나라가 남음', seen() == rate('kr') and picked('kr'), seen())
    sh('cmd uimode night yes')
    time.sleep(4)
    flat('한국 기준 · 다크')
    shot('46-hit-kr-dark')
    sh('cmd uimode night no')
    time.sleep(3)
    sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
    time.sleep(3)
    for _ in range(6):
        u = ui()
        if find('적중률을 보여 줄 나라', u):
            break
        sh('input swipe 500 1500 500 700 400')
        time.sleep(1)
    ok('앱에서도 나라를 고를 수 있음', bool(find('적중률을 보여 줄 나라', u)) and bool(find('✓ 한국', u)))
    shot('46-hit-app')
    n = find('미국', u, exact=True)
    ok('앱의 미국 단추', bool(n))
    if n:
        tap(n)
        time.sleep(2)
        ok('앱에서 미국을 고르면 표시가 바뀜', bool(find('✓ 미국', ui())))
    sh('input keyevent 4')   # 앱 화면을 닫는다(홈으로만 나가면 시험판 위에 앱이 그대로 떠 있다)
    time.sleep(2)
    base = raw()
    fake(base, lambda z: z.pop('hr'))
    board('1,380,430,0')
    time.sleep(2)
    ok('적중률을 못 받았으면 칸이 없음(숫자를 만들지 않음)', not seen() and bool(name(mine())))
    shot('46-hit-none')
    put(base)
    go('hit-us', lambda u: next((x for x in u if x['id'] == 'v1'), None), ['미국 110종목 기준', f"{HJ['c']['us']['n']}종목 기준"], '1,380,430,0', 90)
    ok('펼친 화면으로 바뀜', fold(False))
    board('1,650,480,0')
    us = flat('적중률 · 펼침')
    ok('펼친 화면도 미국 기준', seen(us) == rate('us'), seen(us))
    shot('46-hit-open')
    fold(True)

if '2' in PART:
    C = S['cal']['l']
    today = D.date.fromisoformat(sh('TZ=Asia/Seoul date +%F').strip())
    first = today - D.timedelta(days=(today.weekday() + 1) % 7)
    day = lambda d: next((x for x in ui() if x['d'].startswith(f'{d.month}월 {d.day}일 ')), None)
    ev = lambda us: [x['t'] for x in us if x['id'] == 'en']
    print('CAL', S['cal']['ok'], len(C), C[:3], today, first)
    ok('실적 자료를 받음', S['cal']['ok'] and len(C) > 0)

    def month(b, i):
        board(b)
        us = flat(b)
        cells = [x['d'] for x in us if re.match(r'\d+월 \d+일 .요일 실적', x['d'])]
        want = []
        for k in range(len(cells)):
            d = first + D.timedelta(days=k)
            want.append(f"{d.month}월 {d.day}일 {'월화수목금토일'[d.weekday()]}요일 실적 {sum(c['d'] == d.isoformat() for c in C)}종목")
        ok(b + ' · 달력 날짜와 종목 수', len(cells) >= 7 and cells == want, [len(cells)] + [(a, c) for a, c in zip(cells, want) if a != c][:3])
        dots = sum(x['id'][:2] in ('du', 'dk') for x in us)
        ok(b + ' · 목록이 보임', len(ev(us)) >= 2 and ev(us)[0] == C[0]['n'], (len(ev(us)), ev(us)[:3]))
        ok(b + ' · 신호·로봇은 없음', not any(w in texts(us) for w in ('로봇', '신호', '뉴스')))
        shot(f'44-cal-{i}')
        print('CAL', b, '주', len(cells) // 7, '점', dots, '보이는 줄', len(ev(us)), flush=True)

    # ── 5. 실적 캘린더 집중
    for i, b in enumerate(['5,380,430,0', '5,380,690,0', '5,336,560,0', '5,300,260,0']):
        month(b, i + 1)
    board('5,380,690,0')
    got = scroll(ev)
    want = [c['n'] for c in C]
    ok('실적 목록을 끝까지 밀면 모두', sorted(got) == sorted(want), f'{len(got)}/{len(want)}')
    # 날짜 누르기 → 그날만 → 전체 보기
    board('5,380,690,0')
    on = [D.date.fromisoformat(c['d']) for c in C]
    d = next(x for x in on if x > today)
    tap(day(d))
    us = wait(lambda: (lambda u: u if find('전체 보기', u) else None)(mine()), 15) or mine()
    ok('날짜를 누르면 그날 종목만', ev(us) == [c['n'] for c in C if c['d'] == d.isoformat()] and bool(find(f'{d.month}월 {d.day}일', [x for x in us if x['id'] == 'cl_t'])), (d.isoformat(), ev(us)))
    shot('45-day')
    e = next(first + D.timedelta(days=k) for k in range(1, 28) if first + D.timedelta(days=k) > today and first + D.timedelta(days=k) not in on)
    tap(day(e))
    ok('일정 없는 날은 없다고 적음', bool(wait(lambda: find('이 날은 관심종목 실적 일정이 없어요', ui()), 15)), e.isoformat())
    shot('45-day-none')
    tap(find('전체 보기', ui()))
    ok('전체 보기로 돌아감', bool(wait(lambda: find('다가오는 실적', ui()), 15)) and ev(mine())[:1] == [C[0]['n']])
    base = raw()
    # 한국 확정일·보류, 조회 실패, 자료 없음, 예전 앱에서 넘어온 자료
    t = today.isoformat()

    def mix(z):
        z['cal']['l'] = [dict(t='AMZN', n='아마존', d=t, w='AMC', kr=False, s=False, h=True), dict(t='000660.KS', n='SK하이닉스', d=t, w='', kr=True, s=True, h=True), dict(t='BRK-B', n='버크셔해서웨이 클래스 비 보통주', d=t, w='', kr=False, s=False, h=False)] + z['cal']['l']
    fake(base, mix)
    board('5,350,520,0')
    wait(lambda: find('아마존', ui()), 30)
    us = flat('보류·확정·미확인')
    T = texts(us)
    wide = lambda s: max([x['b'][2] - x['b'][0] for x in us if x['id'] == 'et' and x['t'] == s] or [0])
    ok('긴 이름 옆의 상태 글자가 끝까지 보임', wide('확정일') and wide('시간 미확인') >= wide('확정일') / 3 * 5, [wide('확정일'), wide('시간 미확인')])   # 한글 세 글자 너비로 다섯 글자가 들어가는지
    ok('보류 · 확정일 · 시간 미확인 표시', all(w in T for w in ('보류', '확정일', '시간 미확인', '장 종료 후')), T[-300:])
    shot('45-mix')
    fake(base, lambda z: z['cal'].update(ok=False, l=[]))
    board('5,380,520,0')
    ok('조회 실패와 일정 없음을 구분', bool(wait(lambda: find('실적 날짜를 조회하지 못했어요', ui()), 30)))
    shot('45-bad')
    fake(base, lambda z: z['cal'].update(ok=True, l=[]))
    board('5,380,520,0')
    ok('일정이 없으면 없다고 적음', bool(wait(lambda: find('날짜가 나온 관심종목 실적이 없어요', ui()), 30)))
    b0 = prefs()['ok']
    fake(base, lambda z: z.pop('cal'), 'old|tags|from|1.1.0')
    board('5,380,520,0')
    q = wait(lambda: (lambda x: x if (json.loads(x['snap']) if x.get('snap') else {}).get('cal') else None)(prefs()), 120)
    ok('예전 앱의 자료로 붙이면 실적 날짜를 새로 받음', bool(q))
    time.sleep(1.5)
    ok('새로 받은 뒤 목록이 나옴', ev(mine())[:1] == [C[0]['n']])
    sh('cmd uimode night yes')
    time.sleep(4)
    board('5,380,600,0')
    flat('실적 다크')
    shot('46-cal-dark')
    sh('cmd uimode night no')
    time.sleep(2)
    ok('펼친 화면으로 바뀜', fold(False))
    for i, b in enumerate(['5,650,480,0', '5,650,690,0', '5,650,300,0']):
        month(b, f'open-{i + 1}')
    fold(True)
    go('cal-title', lambda u: next((x for x in u if x['id'] == 'cl_t'), None), ['실적 일정'], '5,380,520,0', 90)
    go('cal-stock', lambda u: next((x for x in u if x['id'] == 'en'), None), [C[0]['n']], '5,380,520,0', 90)

    # ── 6. 앱에서 붙이기 → 바탕화면
    sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
    time.sleep(2)
    us = ui()
    T = [x['t'] for x in us]
    ok('앱: 네 가지 위젯 이름', [x for x in T if x in ('종합 전체', '신호 집중', '옵션·경제 집중', '실적 캘린더 집중')] == ['종합 전체', '신호 집중', '옵션·경제 집중', '실적 캘린더 집중'], T[:24])
    shot('47-app')
    n = next((x for x in us if x['t'] == '실적 캘린더 집중'), None)
    tap(next((x for x in us if x['t'] == '붙이기' and n and x['b'][1] > n['b'][1]), None))
    b = wait(lambda: next((x for x in ui() if x['t'].lower() in ('add to home screen', 'add automatically', 'add')), None), 15)
    shot('47-pin')
    ok('실적 캘린더 붙이기', bool(b), sh('logcat -d -t 600 | grep -iE "AddItem|pinItem|PinRequest|WidgetsModel" | tail -6')[-700:] if not b else '')
    if b:
        tap(b)
    time.sleep(4)
    sh('input keyevent KEYCODE_HOME')
    time.sleep(3)
    for _ in range(4):
        if any(x['id'] == 'cl_t' for x in ui()):
            break
        sh('input swipe 900 1200 150 1200 200')
        time.sleep(2)
    us = ui()
    ok('바탕화면의 실적 캘린더', bool(ev(us)), [x['b'] for x in us if x['id'] == 'evs'])
    shot('47-home')
    if ev(us) and day(d):
        tap(day(d))
        ok('바탕화면에서도 날짜를 누르면 그날만', bool(wait(lambda: find('전체 보기', ui()), 15)))
        shot('47-home-day')

c = sh('logcat -d -b crash | head -40').strip()
ok('앱 멈춤 없음', 'jigeumini' not in c, c[:900] if 'jigeumini' in c else '')
# 화면 읽기 도구가 남기는 칸 정보에는 '; error: null'(오류 없음)이 늘 들어 있다 → 그 글자만 지우고 찾는다(줄은 버리지 않는다)
# 'AppWidgetManager' 줄은 위젯을 만든 앱 쪽이 남긴다 → 어느 앱인지 번호(uid)로 가려 우리 것만 본다. 바탕화면이 남기는 줄은 모두 본다
me = re.findall(r'uid:(\d+)', sh(f'pm list packages -U {PK}'))[:1]
rows = [x.split() for x in sh('logcat -d -v uid | grep -E "AppWidgetHostView|RemoteViews" | sed "s/; error: null//g" | grep -iE "error|exception|fail|fillin" | tail -20').strip().split('\n') if x.strip()]
uid = lambda u: str(10000 + int(u.split('_a')[1])) if '_a' in u else u
e = [' '.join(x) for x in rows if not ('AppWidgetManager:' in x and me and uid(x[2]) != me[0])]
rest = sorted({uid(x[2]) for x in rows if 'AppWidgetManager:' in x and me and uid(x[2]) != me[0]})
print('UID', me, '다른 앱', rest, [sh(f'pm list packages --uid {u}').strip() for u in rest], flush=True)
ok('위젯 그리기 오류 없음', bool(me) and not e, ' // '.join(x[:300] + ' … ' + x[-200:] for x in e)[-1500:])
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad), f'{time.time() - t0:.0f}초')
srv.kill()
sys.exit(1 if bad else 0)
