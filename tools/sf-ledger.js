#!/usr/bin/env node
/** 강한매수 실패 연구 자체 시험 4 — 원장(signals.json)을 화면과 같은 순서로 읽어 종목·날짜별 등급만 찍는다(읽기 전용). */
const fs = require('fs'), H = require('./_harness');
const ctx = H.buildContext({ tail: `
  this.go = d => { state.data = normalize(d); const o = {};
    allStocks().forEach(s => { const hs = histStocks(s); if (!hs) return; let p = null; const m = o[s.ticker] = {};
      hs.forEach(r => { r._prevOverallGrade = p; p = evaluate(r).grade; m[r.last_date] = p; }); });
    return o; };` });
process.stdout.write(JSON.stringify(ctx.go(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')))));
