/**
 * ⭐ 55% 표시 기준 상수(ID_STAR_GATE) 생성기 — 원호스트 허락 2026-12-18(docs/2026-12-17-intraday-v3.md §21)
 *
 * 무엇: 기존 상승 별표(⭐)를 기본 화면에 보일지 정하는 '표시 기준'. 산식(별표가 언제 뜨는지)은 그대로 두고, 화면에 보일지만 고른다.
 * 숫자 출처: backtest/intraday-v2.json 의 별표별 '독립 검증 구간'(meta.ind) 값만 — 손으로 옮겨 적지 않는다
 *   (tools/intraday-trial-check.js 가 이 출력과 index.html 의 상수를 글자까지 대조).
 * 트랙을 섞지 않는다:
 *   us0  = 미장 지연 없음        → by.us.ind[보유 시간]
 *   kr20 = 국장 20분 지연(화면)  → by.kr.ind_d20[보유 시간]
 *   kr5  = 국장 5분 이내(캡처)   → 별표 단위 독립 측정이 없다 → 상수에 넣지 않음 = '미측정'(기본 화면에서 숨김)
 * 보유 시간 = 그 별표의 원 연구 시간(hz) 하나. 결과를 보고 고른 시간이 아니다.
 * 통과 = 적중 ≥ 55% ∧ 사건 ≥ 15(연구 신호 ID_RSIG_X 와 같은 표본 하한). 개발 구간(dev)은 후보를 찾은 구간이라 쓰지 않는다.
 * 55%는 '표시 기준'이지 통계 검증 통과가 아니다 — 비용 뒤 평균(net)을 따로 싣는다.
 *
 * 사용: node tools/intraday-star-gate-gen.js   → 'const ID_STAR_GATE = …;' 한 줄
 */
const fs = require('fs'), path = require('path');
const MIN = 55, MIN_N = 15;
function gen(){
  const V = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'backtest', 'intraday-v2.json'), 'utf8'));
  const s = {};
  for (const st of V.stars || []){
    const hz = st.hz || 15, k = 'm' + hz, o = { nm: st.name, hz };
    const put = (trk, x) => { if (x && x[k] && x[k].n) o[trk] = [x[k].hit, x[k].n, x[k].net]; };
    if (st.by && st.by.us) put('us0', st.by.us.ind);
    if (st.by && st.by.kr) put('kr20', st.by.kr.ind_d20);
    s[st.id] = o;
  }
  return { min: MIN, minN: MIN_N, ind: (V.meta && V.meta.ind) || null, src: 'backtest/intraday-v2.json', s };
}
module.exports = { gen, MIN, MIN_N };
if (require.main === module) process.stdout.write('const ID_STAR_GATE = ' + JSON.stringify(gen()) + ';\n');
