// 미장 백업 건너뛰기 시험 — update.yml 안의 스크립트를 그대로 꺼내 돌린다(다시 짜지 않는다). 읽기만 한다.
// node tools/test_us_backup_skip.js          가짜 응답으로 경우별 확인
// node tools/test_us_backup_skip.js --live   실제 GitHub 기록으로 지금 백업이 오면 어떻게 될지 확인(gh 필요)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/update.yml'), 'utf8');
const body = yml.slice(yml.indexOf('id: us\n')).split('script: |\n')[1].split('\n  update:')[0].replace(/^ {12}/gm, '');
const run = async (github, ev, at) => {
  const out = {}, log = [], RealDate = Date;
  const FakeDate = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(at || RealDate.now()); } };
  const core = { setOutput: (k, v) => { out[k] = v; }, info: m => log.push(m), warning: m => log.push('경고 ' + m) };
  const context = { eventName: ev.name, payload: { schedule: ev.sch }, repo: { owner: 'ShouldIBuyThis', repo: 'stock-signals' }, runId: 999 };
  await new (Object.getPrototypeOf(async function () {}).constructor)('github', 'context', 'core', 'Date', body)(github, context, core, FakeDate);
  return { skip: out.skip, log: log.join(' / ') };
};
const SCH = { name: 'schedule', sch: '20 17 * * 1-5' };
const mock = o => {
  const asked = [];
  return { asked, request: async () => { if (o.err) throw new Error('응답 없음'); return { data: JSON.stringify(o.sig) }; },
    rest: { repos: { listCommits: async q => { asked.push(q.path); return { data: o.saved ? [{ commit: { committer: { date: o.saved } } }] : [] }; } },
      actions: { listWorkflowRuns: async () => ({ data: { workflow_runs: o.runs || [] } }),
        listJobsForWorkflowRun: async q => ({ data: { jobs: [{ name: 'precheck', conclusion: 'success' }, { name: 'deploy', conclusion: o.jobs[q.run_id] }] } }) } } };
};
const sig = (day, old) => ({ stocks: [{ ticker: 'AAPL', last_date: day }, { ticker: 'MAGA', last_date: old || day }, { ticker: '005930.KS', last_date: '2026-01-01' }],
  qqq_card: { ticker: 'QQQ', last_date: day }, spy_card: { ticker: 'SPY', last_date: day } });
const good = { saved: '2026-12-22T22:17:00Z', sig: sig('2026-12-22'), runs: [{ id: 1, updated_at: '2026-12-22T22:19:00Z' }], jobs: { 1: 'success' } };
const AT = '2026-12-23T01:40:00Z';   // 뉴욕 12-22 20:40
(async () => {
  if (process.argv.includes('--live')) {
    const api = (u, raw) => { const t = execFileSync('gh', ['api', ...(raw ? ['-H', 'Accept: application/vnd.github.raw'] : []), u], { encoding: 'utf8', maxBuffer: 5e7 }); return { data: raw ? t : JSON.parse(t) }; };
    const R = 'repos/ShouldIBuyThis/stock-signals';
    const gh = { request: async () => api(`${R}/contents/signals.json?ref=main`, true),
      rest: { repos: { listCommits: async q => api(`${R}/commits?sha=main&path=${q.path}&per_page=1`) },
        actions: { listWorkflowRuns: async q => api(`${R}/actions/workflows/update.yml/runs?branch=main&status=success&per_page=50&created=${encodeURIComponent(q.created)}`),
          listJobsForWorkflowRun: async q => api(`${R}/actions/runs/${q.run_id}/jobs`) } } };
    console.log(await run(gh, SCH)); return;
  }
  const T = [
    ['정상 갱신·배포됨 → 건너뜀', good, SCH, AT, 'true'],
    ['스냅샷 없음(정시 실패·휴장일) → 갱신', { ...good, saved: null }, SCH, AT, 'false'],
    ['한 종목이 전날 값(12/18 MAGA 사례) → 갱신', { ...good, sig: sig('2026-12-22', '2026-12-21') }, SCH, AT, 'false'],
    ['저장했지만 배포 실패 → 갱신', { ...good, jobs: { 1: 'failure' } }, SCH, AT, 'false'],
    ['건너뛴 실행만 성공 → 갱신', { ...good, jobs: { 1: 'skipped' } }, SCH, AT, 'false'],
    ['저장 전에 끝난 배포뿐 → 갱신', { ...good, runs: [{ id: 1, updated_at: '2026-12-22T22:00:00Z' }] }, SCH, AT, 'false'],
    ['확인 중 오류 → 갱신', { ...good, err: 1 }, SCH, AT, 'false'],
    ['수동 실행 → 갱신', good, { name: 'workflow_dispatch' }, AT, 'false'],
    ['코드 푸시 → 갱신', good, { name: 'push' }, AT, 'false'],
    ['국장 schedule → 이 단계는 관여 안 함', good, { name: 'schedule', sch: '10 16 * * 1-5' }, AT, 'false'],
  ];
  let bad = 0;
  for (const [n, o, ev, at, want] of T) { const r = await run(mock(o), ev, at); if (r.skip !== want) bad++; console.log(r.skip === want ? '통과' : '실패', n, '|', r.log); }
  // 늦게 온 백업이 보는 거래일: 다음 날 장중 → 전날, 월요일 새벽 → 금요일, 여름(EDT)
  for (const [at, want] of [['2026-12-23T16:00:00Z', '2026-12-22'], ['2026-12-21T13:00:00Z', '2026-12-18'], ['2026-12-21T21:40:00Z', '2026-12-21'], ['2026-07-14T20:40:00Z', '2026-07-14'], ['2026-07-14T19:40:00Z', '2026-07-13']]) {
    const m = mock(good); await run(m, SCH, at); const ok = m.asked[0] === `history/us/${want}.json`; if (!ok) bad++; console.log(ok ? '통과' : '실패', '기준 거래일', at, '→', m.asked[0]);
  }
  console.log(bad ? `실패 ${bad}` : '전부 통과'); process.exit(bad ? 1 : 0);
})();
