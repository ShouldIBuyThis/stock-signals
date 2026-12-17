#!/usr/bin/env python3
"""장중 연구 '상승 적중 55% 이상' 칸 전수표 — 기존 연구 JSON만 읽는다(API 호출·재계산 없음).

입력: backtest/intraday-v31.json(최신 · 국장 1차 표본 수정판) · backtest/intraday-v2.json(이전 연구 · 정의가 다름)
      v3(intraday-v3.json)은 v3.1이 같은 정의를 수정된 표본으로 다시 잰 것이라 넣지 않는다(이중 계산 방지).
출력: backtest/intraday-55.json · 화면에는 요약만 찍는다.

- 55%는 '연구 신호 표시 기준'일 뿐 통계 검증 통과가 아니다. 검증 = v3.1 사전 등록 기준
  (사건 ≥ 50 · 비용 뒤 > 0 · 적중 ≥ 기준선 + 3%p · BH q < 0.10 · 이웃 임계값 고원)을 모두 넘는 것.
  v3.1 2차 후보(stage2)만 BH 보정까지 했고 0개 통과했다. 나머지 칸은 사후 조회라 다중 비교 보정이 없다 → '검증 안 됨'.
- 구간: v3.1 'all' = 전체 구간(개발 포함 · 독립 아님), 's2' = 독립 검증(11-10~12-16 · 개발과 다른 종목).
        v2 'dev' = 개발 구간(08-19~11-09), 'ind' = 독립(11-10~12-16).
- 지연(트랙): us0 = 미장 무지연 · kr20 = 국장 20분(지금 야후) · kr5 = 국장 5분(증권사 API 목표 · 캡처) · kr0 = 국장 무지연(참고 · 쓸 수 없음).
- 표본 등급(방법론 §5-1): 50+ 사용 가능 · 30~50 방향만 · 15~30 참고 · 15 미만 신뢰 불가.
사용: python3 tools/intraday-55-inventory.py [--min 55] [--out backtest/intraday-55.json]
"""
import argparse, json
from pathlib import Path

R = Path(__file__).resolve().parent.parent
HL = {'m5': '5분', 'm15': '15분', 'm30': '30분', 'm60': '60분', 'm120': '120분', 'cl': '종가'}
SPLIT = {'all': '전체 구간', 's2': '독립 검증', 's1': '개발 구간', 'dev': '개발 구간', 'ind': '독립 검증'}


def grade(n):
    return '사용 가능' if n >= 50 else '방향만' if n >= 30 else '참고' if n >= 15 else '신뢰 불가'


def why_not(c, base_hit=None, bh=None):
    """사전 등록 기준 중 이 칸 숫자만으로 확인되는 것 — 하나라도 걸리면 미통과. BH는 2차 후보만 했다."""
    r = []
    if (c.get('n') or 0) < 50: r.append(f"사건 {c.get('n')} < 50")
    if c.get('net') is not None and c['net'] <= 0: r.append(f"비용 뒤 {c['net']:+.3f}% ≤ 0")
    if c.get('net') is None: r.append('비용 뒤 미기록')
    b = base_hit if base_hit is not None else c.get('baseHit', c.get('bh'))
    if b is not None and c.get('hit') is not None and c['hit'] < b + 3: r.append(f"적중 {c['hit']}% < 기준선 {b}+3")
    r.append(bh or '다중 비교 보정 없음(사후 조회)')
    return r


def row(src, mkt, track, formula, cond, split, h, c, valid=None, note=None, base_hit=None):
    return {'src': src, 'mkt': mkt, 'track': track, 'formula': formula, 'cond': cond, 'split': split, 'h': h, 'hl': HL.get(h, h),
            'hit': c.get('hit'), 'n': c.get('n'), 'days': c.get('days'), 'tks': c.get('tks'),
            'gross': c.get('mean'), 'net': c.get('net'), 'baseHit': base_hit if base_hit is not None else c.get('baseHit', c.get('bh')),
            'grade': grade(c.get('n') or 0), 'passed': False, 'why': valid if valid is not None else why_not(c, base_hit), 'note': note}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--min', type=float, default=55.0); ap.add_argument('--out', default=str(R / 'backtest' / 'intraday-55.json'))
    a = ap.parse_args(); MIN = a.min
    d = json.load(open(R / 'backtest' / 'intraday-v31.json')); v2 = json.load(open(R / 'backtest' / 'intraday-v2.json'))
    out = []
    keep = lambda c: c and c.get('hit') is not None and c['hit'] >= MIN and (c.get('n') or 0) > 0
    mk_of = lambda tr: 'us' if tr.startswith('us') else 'kr'

    # ── v3.1 ①: 이름 붙은 사건(hz) — 별표·첫 별표·CONS·상승 흐름·wait·지정가·적삼병
    for k, H in d['hz'].items():
        name, sp, tr = k.split('|')
        bl = (d['baseline'].get(f'{sp}|{tr}') or {})
        for h, c in H.items():
            if keep(c): out.append(row('v3.1', mk_of(tr), tr, name, '전체', SPLIT[sp], h, c, base_hit=(bl.get(h) or {}).get('hit', c.get('baseHit'))))
    # ── v3.1 ②: 첫 별표 + 조건
    for k, G in d['first'].items():
        sp, tr = k.split('|'); bl = (d['baseline'].get(k) or {})
        for combo, H in G.items():
            for h, c in (H or {}).items():
                if keep(c): out.append(row('v3.1', mk_of(tr), tr, '첫 별표 ' + combo.replace('+ ', '∧ '), '전체', SPLIT[sp], h, c, base_hit=(bl.get(h) or {}).get('hit')))
    # ── v3.1 ③: 사전 등록 5산식 비교(comp) — 평균(비용 전)은 이 표에 기록이 없다
    for k, T in d['comp'].items():
        sp, tr = k.split('|')
        for code, r in T['rows'].items():
            if code == 'BASE' or r.get('none'): continue
            for h, c in (r.get('cells') or {}).items():
                if keep(c): out.append(row('v3.1', mk_of(tr), tr, f"{code} {r['label']}", '전체', SPLIT[sp], h, c, note='비용 전 평균은 비교표에 기록 없음'))
    # ── v3.1 ④: 국면·전날 조건 교차(주의장 포함)
    for base, S in d['cross'].items():
        for k, C in S.items():
            sp, tr = k.split('|'); bl = (d['baseline'].get(k) or {})
            for cond, H in C.items():
                for h, c in (H or {}).items():
                    if keep(c): out.append(row('v3.1', mk_of(tr), tr, {'star': '별표(사건)', 'first': '첫 별표', 'up': '상승 흐름 진입'}.get(base, base), cond, SPLIT[sp], h, c,
                                               base_hit=(bl.get(h) or {}).get('hit'), note='주의장 칸' if '주의' in cond else None))
    # ── v3.1 ⑤: 역발상 사건(하락 쪽 신호를 매수로 본 것)
    for name, S in d['contra']['events'].items():
        for k, H in S.items():
            sp, tr = k.split('|')
            if sp not in SPLIT: continue
            for h, c in (H or {}).items():
                if keep(c): out.append(row('v3.1', mk_of(tr), tr, '역발상: ' + name, '전체', SPLIT[sp], h, c))
    # ── v3.1 ⑥: 2차 후보(stage2) — 이것만 BH 보정까지 했다
    for e in d['stage2']:
        tr = e['track']
        for sp in ('s1', 's2'):
            c = e.get(sp) or {}
            # 원본 why는 JS가 독립 구간 0건일 때 'undefined'를 남긴 문자열이 있다(원본 JSON은 고치지 않음) → 0건이면 그 사실만 적는다
            w2 = list(e.get('why') or ['미통과'])
            if not (e.get('s2') or {}).get('n'): w2 = ['독립 검증 구간 사건 0건(판정 불가)'] + [w for w in w2 if 'undefined' not in w and not w.startswith('사건 0')]
            if keep(c):
                out.append(row('v3.1 2차 후보', mk_of(tr), tr, f"{e['base']} ∧ {e['label']}", '전체', SPLIT[sp], e['h'], c,
                               valid=(['개발 구간 숫자(판정에 안 씀)'] if sp == 's1' else []) + w2))
    # ── v3.1 ⑦: 지연 비교 창(1분봉 약 30일 · 2차 종목)
    for k, G in d['delay'].items():
        base, m = k.split('|')
        for bar, D in G.items():
            if bar == 'base1': continue
            for dl, H in D.items():
                tr = f"{m}{dl}" + ('·1분봉' if bar == 'm1' else '')
                for h, c in (H or {}).items():
                    if keep(c): out.append(row('v3.1 지연 비교', m, tr, base, '전체', '지연 비교 창(11-18~12-17)', h, c))
    # ── v2: ⭐ 후보 6종(개발·독립 · 국장은 무지연/20분 따로)
    for s in v2['stars']:
        for m, B in s['by'].items():
            parts = [('dev', 'us0' if m == 'us' else 'kr0'), ('ind', 'us0' if m == 'us' else 'kr0')] + ([('dev_d20', 'kr20'), ('ind_d20', 'kr20')] if m == 'kr' else [])
            for key, tr in parts:
                for h, c in (B.get(key) or {}).items():
                    if keep(c):
                        sp = 'dev' if key.startswith('dev') else 'ind'
                        out.append(row('v2', m, tr, f"⭐ {s['name']}", '전체', SPLIT[sp], h, c, base_hit=(B.get('base_ind') or {}).get('hit') if sp == 'ind' else None,
                                       valid=[f"v2 판정 미통과: {B.get('why')}"] + why_not(c, (B.get('base_ind') or {}).get('hit') if sp == 'ind' else None)[:-1] + [f"v2 BH q {B.get('q')}"]))
    # ── v2: 상태 × 조건 교차(국장 = 20분 지연 · 미장 무지연) — 전날 주의 포함
    TYP = v2.get('names') or {}
    for c0 in v2['cross']:
        m = c0['mk']; tr = 'kr20' if m == 'kr' else 'us0'
        for h in ('m15', 'm60'):
            for sp in ('dev', 'ind'):
                c = (c0.get(h) or {}).get(sp)
                if keep(c):
                    out.append(row('v2', m, tr, f"{TYP.get(c0['typ'], c0['typ'])}", c0['x'], SPLIT[sp], h, c,
                                   note='주의장 칸' if '주의' in c0['x'] else None))
    # 실제로 뺀 비용(비용 전 − 비용 뒤) — v2 국장 칸 중 공제가 0.03%면 ETF 사건만 있는 칸(v2 비용: 국장 ETF 0.03% · 주식 0.21%)
    for x in out:
        x['cost'] = round(x['gross'] - x['net'], 3) if x['gross'] is not None and x['net'] is not None else None
        if x['src'] == 'v2' and x['mkt'] == 'kr' and x['cost'] is not None and x['cost'] < 0.1:
            x['note'] = ((x['note'] + ' · ') if x['note'] else '') + 'ETF 사건만(비용 0.03%) — 주식 칸과 비교 불가'
    # 날짜 몰림 — 거래일 10일 미만이면 하루이틀 장세가 적중률을 만든 것일 수 있다(주의장 칸이 대표적)
    for x in out:
        x['conc'] = x['days'] is not None and x['days'] < 10
        if x['conc']: x['why'] = [f"{x['days']}거래일에 몰림(10일 미만)"] + x['why']
    # 같은 칸 중복 제거 — 이름만 다르고 사건이 같은 칸(예: 별표 전체 = 상태 0단계)은 하나로 두고 다른 이름을 alias에 적는다
    seen, ded = {}, []
    for x in out:
        k = (x['src'], x['mkt'], x['track'], x['split'], x['h'], x['hit'], x['n'], x['gross'], x['days'])
        if k in seen: seen[k].setdefault('alias', []).append(f"{x['formula']} · {x['cond']}"); continue
        seen[k] = x; ded.append(x)
    nDup = len(out) - len(ded); out = ded
    out.sort(key=lambda x: (x['mkt'], x['track'], x['split'], -(x['n'] or 0)))
    summ = {}
    for x in out:
        k = f"{x['mkt']}|{x['track']}|{x['split']}"; s = summ.setdefault(k, {'cells': 0, 'n50': 0, 'net+': 0, 'caution': 0, 'conc': 0})
        s['cells'] += 1; s['conc'] += x['conc']; s['etf'] = s.get('etf', 0) + bool(x['note'] and 'ETF' in x['note']); s['n50'] += (x['n'] or 0) >= 50; s['net+'] += (x['net'] or 0) > 0; s['caution'] += bool(x['note'] and '주의' in x['note'])
    res = {'meta': {'min': MIN, 'src': ['backtest/intraday-v31.json', 'backtest/intraday-v2.json'], 'excluded': 'intraday-v3.json(v3.1로 대체)',
                    'passed': sum(x['passed'] for x in out), 'dupMerged': nDup,
                    'rule': '55%는 연구 신호 표시 기준 · 통계 검증 통과 아님 · 과거 적중률은 미래 상승 확률이 아님',
                    'cost': '미장 왕복 0.05% · 국장 주식 왕복 세금 0.21% + 진입·청산 1호가(v3.1) / v2는 국장 주식 0.21%'},
           'summary': summ, 'rows': out}
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"55%↑ 칸 {len(out)}개(같은 칸 {nDup}개 합침) · 통계 검증 통과 {res['meta']['passed']}개 → {a.out}")
    for k, s in sorted(summ.items()): print(f"  {k:38s} 칸 {s['cells']:4d} · 사건50+ {s['n50']:3d} · 비용 뒤 +{s['net+']:3d} · 주의장 {s['caution']} · 10일 미만 몰림 {s['conc']}" + (f" · ETF만 {s['etf']}" if s.get('etf') else ''))


if __name__ == '__main__':
    main()
