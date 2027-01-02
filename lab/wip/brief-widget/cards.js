// 카드 = 그래프 → 왜 그런지 → 볼 것. 폭 w(안쪽)만 바꿔 어디서든 같은 카드를 쓴다
const {C,o,T,h,svg}=require('./mock.js');
module.exports=(m)=>{const g=c=>svg(c,m),t=(...a)=>a.filter(Boolean).map(x=>`<p class="t">${h(x)}</p>`).join(''),s=x=>x?`<p class="s"><em>볼 것</em>${h(x)}</p>`:'',card=(a,b,body,cls='')=>`<section class="c ${cls}"><h2>${a}<i>${b||''}</i></h2>${body}</section>`,cn=v=>C.dir(v),P=C.pct;
const d=(x,w)=>{const l=x.line;return `<div><p class="nm"><span class="ell">${x.n}</span><span class="${cn(x.r)}">${P(x.r)}</span></p>${g(C.line(x,w,88))}</div>`};
const st=(x,w,lab)=>`<div><p class="sub">${lab}</p><p class="nm"><span class="ell">${x.n}</span><span class="${cn(x.r)}">${P(x.r)}</span></p>${g(C.candle(x,o.from,w,104))}<p class="sm">${x.why?(x.k==='near'?'가능한 해석 · ':'언론 · ')+`<b>${x.why}</b>`:'뚜렷한 이유 확인 안 됨'}</p></div>`;
const rep=L=>L.find(x=>(x.k==='said'||x.k==='near')&&x.why)||L[0];
const K={
 hero:(full)=>`<div class="hero"><div class="k"><span>지금이니? 주간 브리핑</span><span>${C.md(o.from)}~${C.md(o.to)}</span></div><h1>${o.title}</h1>${full?`<p>${h(T.lead.join(' '))}</p>`:''}</div>`,
 ix:w=>card('이번 주 지수','점선 = 지난주 종가 · 흐린 요일 = 휴장',g(C.index(o,w,164))+t(T.wide)+s(T.ixSee)),
 mood:w=>card('시장 심리','○ 지난주 → ● 이번 주',g(C.mood(o,w,74,1.15))+t(T.mood[0])+s(T.moodSee)),
 rot:(k,w)=>card((k==='us'?'미국':'한국')+' 테마 순환매','지난주 → 이번 주 순위',g(C.slope(o,k,w,k==='us'?200:212))+t(T['rot_'+k].why+' '+T['rot_'+k].mean,T['rot_'+k].flow+' '+T['rot_'+k].move)+s(T['rot_'+k].see)),
 bar:(k,w)=>{const b=C.bars(o,k,w,252),z=o.th[k];return card((k==='us'?'미국':'한국')+' 강한 테마 · 약한 테마',b.note,g(b)+`<div class="div"></div><div class="two">${d(z.up[0],(w-10)/2)}${d(z.dn[0],(w-10)/2)}</div><p class="sub" style="margin-top:4px">최근 20거래일 · 회색 = ${k==='us'?'S&amp;P500':'KODEX 200'} · 옅은 칸 = 이번 주</p>`+t(T['bar_'+k])+s(T['barSee_'+k]))},
 stock:w=>{const c=(w-12)/2,u=o.th.us,k=o.th.kr;return card('대표 종목','최근 20거래일 일봉',`<div class="two">${st(rep(u.su),c,'미국 강세')}${st(rep(u.sd),c,'미국 약세')}</div><div class="div"></div><div class="two">${st(rep(k.su),c,'한국 강세')}${st(rep(k.sd),c,'한국 약세')}</div>`+t(rep(u.su).one&&`**${rep(u.su).n}** · `+rep(u.su).one,rep(u.sd).one&&`**${rep(u.sd).n}** · `+rep(u.sd).one)+s(T.stSee_us))},
 fac:w=>{const li=(L,c)=>L.map(x=>`<p class="li"><span class="${c}">${x[0]}</span>${h(x[1])}</p>`).join('');return card('긍정 요인 · 주의 요인','오른 종목 = S&P500 기준',g(C.factors(o,w,190))+`<div class="div"></div><p class="sub" style="margin-bottom:4px">평소보다 늘어난 뉴스 · 점선 = 평소</p>`+g(C.news(o,w,72))+`<div class="div"></div>`+(T.good.length?`<p class="nm pos">긍정</p>${li(T.good,'')}`:'')+(T.bad.length?`<p class="nm cau" style="margin-top:7px">주의</p>${li(T.bad,'')}`:'')+s(T.opSee+' '+T.opMean))},
 ai:w=>card('AI 관찰 테마',o.ai.sig?'정식 픽 있음':'정식 픽 없음',g(C.ai(o,w,220))+t(T.ai.join(' '))+s(T.aiSee)),
 next:w=>card('다음 주',`${C.md(o.next.a)}~${C.md(o.next.b)}`,g(C.week(o,w,66))+`<p class="sub" style="margin:11px 0 3px">나스닥100(QQQ) · 회색 = 20일 평균</p>`+g(C.qline(o,w,120))+`<p class="t"><span class="l pos">좋은 쪽</span>${h(o.next.good)}</p><p class="t"><span class="l cau">나쁜 쪽</span>${h(o.next.bad)}</p>`+s(`**${T.watch.h}**`)),
 bot:w=>{const b=C.bots(o,w,150);return card('로봇 모의매매',b.note,g(b)+t(T.bot.join(' '))+s((T.audit?`**${T.audit}** · `:'')+T.botSee))}};K.rep=rep;K.card=card;K.s=s;K.tx=t;K.g=g;return K};
