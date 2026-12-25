// AI 중계 서버 코드 시험 — 실제 구글을 부르지 않는다. 공식 명세(generateContent)와 같은 모양의 가짜 응답으로 한도·차단·키 보호를 본다. 사용: node tools/ai-worker-test.mjs
let bad = 0; const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "통과" : "실패", n, x); };
const KEY = "TEST-KEY-not-real", good = { answerable: true, lead: "한 줄 답이에요.", points: [{ text: "근거 하나예요.", tone: "good" }], show: ["why", "이상한값"], tickers: ["NVDA", "<b>"] };
let seen = [], plan = [], ping = 0, look = [200, {}];
globalThis.fetch = async (u, o) => { if (!o.body) { ping++; const g = look; return new Response(JSON.stringify(g[1]), { status: g[0] }); } seen.push({ u: String(u), h: o.headers, b: JSON.parse(o.body) }); const p = plan.length ? plan.shift() : [200, good]; if (p === "err") throw new Error("net " + KEY); return new Response(JSON.stringify(p[0] === 200 ? { candidates: [{ content: { parts: [{ text: typeof p[1] === "string" ? p[1] : JSON.stringify(p[1]) }] }, finishReason: "STOP" }] } : p[1]), { status: p[0] }); };
/* 한 곳에만 있는 객체(Gate)를 흉내 낸다 — 저장소는 Map, 위치 지정도 확인한다 */
let k = 0, disk, gate, hint; const fresh = async () => {
  const m = await import(`../cloudflare/ai-worker.mjs?${++k}`); seen = []; plan = []; disk = new Map(); gate = null; hint = "";
  const boot = e => { gate = new m.Gate({ storage: { get: async n => disk.get(n), put: async (n, v) => { disk.set(n, structuredClone(v)); } }, blockConcurrencyWhile: f => (gate_ready = f()) }, e); };
  return { boot, fetch: (r, e) => m.default.fetch(r, { ...e, GATE: { idFromName: n => n, get: (n, o) => ({ fetch: async (u, i) => { hint = o.locationHint; if (!gate) boot(e); await gate_ready; return gate.fetch(new Request(u, i)); } }) } }) };
};
let gate_ready = null;
const site = "https://shouldibuythis.github.io", env = { GEMINI_API_KEY: KEY };
const ask = (w, q, o = {}) => { const r = new Request("https://x.dev/", { method: "POST", headers: { Origin: o.origin || site, "Content-Type": "application/json", "CF-Connecting-IP": o.ip || "1.1.1.1" }, body: o.raw || JSON.stringify({ q, facts: o.facts || "[종목] 엔비디아 NVDA 현재가 141.83", lang: o.lang }) }); Object.defineProperty(r, "cf", { value: { country: o.cf || "KR" } }); return w.fetch(r, o.env || env); };
const stat = async (w, e, cf) => { const r = new Request("https://x.dev/status"); Object.defineProperty(r, "cf", { value: { country: cf || "KR" } }); return J(await w.fetch(r, e || env)); };
const J = async r => ({ s: r.status, t: await r.clone().text(), j: await r.json(), h: r.headers });

let w = await fresh(), r = await J(await ask(w, "엔비디아 어때?"));
ok("정상 답 · 모르는 값은 버림", r.s === 200 && r.j.lead === good.lead && r.j.show.join() === "why" && r.j.tickers.join() === "NVDA", JSON.stringify(r.j));
ok("키는 머리글에만 · 주소와 응답에 없음", seen[0].h["x-goog-api-key"] === KEY && !seen[0].u.includes(KEY) && !r.t.includes(KEY));
ok("공식 형식(모델·자료·형식 지정·길이 제한)", /models\/gemini-3\.5-flash-lite:generateContent$/.test(seen[0].u) && seen[0].b.generationConfig.responseMimeType === "application/json" && seen[0].b.generationConfig.maxOutputTokens <= 1000 && /\[자료\][\s\S]*\[질문\]/.test(seen[0].b.contents[0].parts[0].text) && !!seen[0].b.systemInstruction);
r = await J(await ask(w, "엔비디아  어때?")); ok("같은 질문은 다시 부르지 않음", r.j.cached && seen.length === 1);
ok("사이트 밖 요청 거절", (await ask(w, "x", { origin: "https://evil.example" })).status === 403 && seen.length === 1);
ok("너무 긴 질문·자료·깨진 요청 거절", (await ask(w, "가".repeat(201))).status === 400 && (await ask(w, "x", { facts: "가".repeat(16001) })).status === 400 && (await ask(w, "x", { raw: "{" })).status === 400 && (await ask(w, "x", { raw: "a".repeat(60001) })).status === 413 && seen.length === 1);
for (const q of ["메일 a@b.co 로 보내줘", "010-1234-5678 이야"]) ok("개인정보 거절", (await ask(w, q)).status === 400 && seen.length === 1);
ok("구글을 부르는 곳은 북미 서부 한 곳", hint === "wnam");
for (const c of ["DE", "GB", "CH", "HK", "CN", "T1"]) ok(`제공할 수 없는 지역 ${c}`, (await ask(w, "지역" + c, { cf: c })).status === 403 && seen.length === 1);
r = await stat(w); ok("상태 확인 — 준비됨", r.j.ready === true && !r.t.includes(KEY)); r = await stat(w, {}); ok("키가 없으면 준비 안 됨", r.j.ready === false && r.j.why === "key"); ok("키가 없으면 부르지 않음", (await ask(w, "키없음", { env: {} })).status === 503 && seen.length === 1);
r = await w.fetch(new Request("https://x.dev/", { method: "OPTIONS", headers: { Origin: site } }), env); ok("사전요청", r.status === 204 && r.headers.get("access-control-allow-origin") === site);

w = await fresh(); const L = []; for (let i = 0; i < 7; i++) L.push((await ask(w, "질문" + i)).status); ok("한 사람 1분 5번까지", L.join() === "200,200,200,200,200,429,429" && seen.length === 5, L.join());
w = await fresh(); const D = []; for (let i = 0; i < 5; i++) D.push((await ask(w, "질문" + i, { ip: "2.2.2." + i, env: { ...env, DAY_MAX: "3" } })).status); r = await stat(w, { ...env, DAY_MAX: "3" }); ok("하루 전체 상한에서 자동 차단", D.join() === "200,200,200,429,429" && seen.length === 3 && r.j.ready === false && r.j.why === "limit", D.join());

const q429 = id => [429, { error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: id }] }] } }];
w = await fresh(); plan = [q429("GenerateRequestsPerDayPerProjectPerModel-FreeTier")]; r = await J(await ask(w, "하루 한도")); ok("기본 모델 하루 한도 → 예비 모델", r.s === 200 && r.j.model === "gemini-3.1-flash-lite" && seen.length === 2);
w = await fresh(); plan = [q429("GenerateRequestsPerDayPerProjectPerModel-FreeTier"), q429("GenerateRequestsPerDayPerProjectPerModel-FreeTier")]; r = await J(await ask(w, "둘 다 한도")); const n1 = seen.length; const r2 = await J(await ask(w, "그 다음 질문", { ip: "3.3.3.3" })); ok("둘 다 하루 한도 → 그날은 구글을 부르지 않음", r.s === 429 && r.j.error === "limit" && r2.j.error === "limit" && seen.length === n1);
w = await fresh(); plan = [q429("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"), q429("GenerateRequestsPerMinutePerProjectPerModel-FreeTier")]; r = await J(await ask(w, "분당 한도")); ok("1분 한도는 잠시 뒤 다시 가능", r.s === 429 && r.j.error === "busy" && (await ask(w, "다시", { ip: "4.4.4.4" })).status === 200);
w = await fresh(); plan = [[400, { error: { message: "thinkingLevel is not supported" } }]]; r = await J(await ask(w, "생각 설정")); ok("생각 단계 설정을 못 받으면 빼고 다시", r.s === 200 && !!seen[0].b.generationConfig.thinkingConfig && !seen[1].b.generationConfig.thinkingConfig);
w = await fresh(); plan = [[404, {}]]; r = await J(await ask(w, "종료된 모델")); ok("종료된 모델 → 예비 모델", r.s === 200 && seen.length === 2);
w = await fresh(); plan = [[403, { error: { message: "bad " + KEY } }]]; r = await J(await ask(w, "키 오류")); ok("키 오류 — 내용 노출 없음", r.s === 502 && r.t === '{"error":"key"}');
w = await fresh(); plan = ["err", "err"]; r = await J(await ask(w, "연결 끊김")); ok("연결 실패 — 내용 노출 없음", r.s === 502 && !r.t.includes(KEY));
w = await fresh(); plan = [[200, "{깨진"]]; r = await J(await ask(w, "깨진 답")); ok("형식이 깨진 답은 버림", r.s === 502 && r.j.error === "form" && seen.length === 1);
w = await fresh(); plan = [[400, { error: { message: "User location is not supported for the API use." } }]]; r = await J(await ask(w, "위치 거절")); ok("구글이 위치를 거절하면 그 이유로 닫음", r.s === 502 && r.j.error === "place" && seen.length === 1 && (await stat(w)).j.why === "place");
w = await fresh(); look = [400, { error: { message: "API key not valid. " + KEY } }]; r = await stat(w); ok("틀린 키면 켜지 않음 · 내용 노출 없음", r.j.ready === false && r.j.why === "key" && !r.t.includes(KEY)); look = [200, {}];
w = await fresh(); ping = 0; await stat(w); await stat(w); await stat(w); ok("상태 확인은 구글을 1시간에 한 번만 봄", ping === 1);
w = await fresh(); const e2 = { ...env, DAY_MAX: "2" }; for (let i = 0; i < 2; i++) await ask(w, "질문" + i, { ip: "5.5.5." + i, env: e2 }); w.boot(e2); r = await J(await ask(w, "다시 켜진 뒤", { ip: "6.6.6.6", env: e2 })); ok("서버가 다시 켜져도 하루 횟수를 이어서 셈 · 저장은 날짜와 횟수뿐", r.j.error === "limit" && seen.length === 2 && [...disk.keys()].join() === "count" && Object.keys(disk.get("count")).join() === "day,n,stop");
w = await fresh(); const e5 = { ...env, DAY_MAX: "5" }, P = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(w, "동시에" + i, { ip: "7.7.7." + i, env: e5 }))); ok("한꺼번에 몰려도 상한을 넘지 않음", P.filter(x => x.status === 200).length === 5 && seen.length === 5);
console.log(bad ? `실패 ${bad}` : "모두 통과"); process.exit(bad ? 1 : 0);
