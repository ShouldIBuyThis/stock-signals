#!/usr/bin/env node
/* 손절 연구 ① — 주간 브리핑 '모의주문 연구 사례'의 주문 전부를 그대로 꺼낸다(읽기 전용). 기준: docs/2027-01-01-exit-low52-prereg.md §3
 * 주문을 다시 만들지 않는다. tools/weekly-cases.js를 그대로 돌리고, 대표 사례만 내보내는 마지막 줄에 '전체 주문과 그 종목의 일봉'만 덧붙인다.
 * 사용: node tools/xs-cases.js 나올파일.json [--asof 2026-12-31] */
const fs = require("fs"), path = require("path"), vm = require("vm"), out = path.resolve(process.argv[2]), i = process.argv.indexOf("--asof"), asof = i > 0 ? process.argv[i + 1] : "2026-12-31";
const f = path.join(__dirname, "weekly-cases.js"); let s = fs.readFileSync(f, "utf8").replace(/^#!.*\n/, "");
const a = "cases: C });\n})()", b = "cases: C, all: L.map(e => Object.assign({}, e, { D: allStocks().find(x => x.ticker === e.t).ohlc60.filter(r => r && r[4] > 0 && r[0] <= asof).map(r => r.slice(0, 6)) })) });\n})()";
if (s.split(a).length !== 2) throw new Error("weekly-cases.js 모양이 달라졌다"); s = s.replace(a, () => b);
const P = Object.assign(Object.create(process), { argv: [process.argv[0], f, "--asof", asof, "--out", out] });
vm.runInThisContext("(function(require,__dirname,process){" + s + "\n})", { filename: f })(m => require(m === "./_harness" ? "./_harness" : m), __dirname, P);
