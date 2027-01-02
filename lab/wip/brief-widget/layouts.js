const {C,o,T,h}=require('./mock.js'),mk=require('./cards.js'),P=C.pct,cn=C.dir;
const W=(w,hh,b,x='')=>`<div class="w" style="width:${w}px;${hh?`height:${hh}px;`:''}${x}">${b}</div>`,N=[['us','미국'],['kr','한국']];
const top=()=>{const j=([k])=>{const t=o.th[k];return(t.lead.pk||t.lead.rk)-t.lead.rk};return N.slice().sort((a,b)=>j(b)-j(a))[0]};
const kit=m=>{const K=mk(m),g=K.g;return{K,g,
 col:(f,gap=18,w=324)=>{const c=(w-gap)/2;return `<div class="two" style="gap:${gap}px">${N.map(([k,n])=>`<div>${f(k,n,c)}</div>`).join('')}</div>`},
 hero:(no,sub,body='')=>`<div class="hero" style="padding:${body?11:9}px 14px"><div class="k"><span>지금이니? 주간 브리핑${sub?` · ${sub}`:''}</span><span>${no?no:`${C.md(o.from)}~${C.md(o.to)}`}</span></div>${body}</div>`,
 box:(x,st='')=>`<section class="c" style="padding:11px 13px;display:flex;flex-direction:column;justify-content:space-between;${st}">${x}</section>`,
 why:(k,n,full)=>`<p class="t"><span class="l">${n}</span>${h(T['rot_'+k].why+(full?' '+T['rot_'+k][full]:''))}</p>`}};
const L={
 all:m=>{const K=mk(m),w=350,i=w-40;return W(w,0,[K.hero(1),K.ix(i),K.mood(i),K.rot('us',i),K.rot('kr',i),K.bar('us',i),K.bar('kr',i),K.stock(i),K.fac(i),K.ai(i),K.next(i),K.bot(i)].join(''))},
 fold:m=>{const K=mk(m),w=720,c=(w-14-6)/2,i=c-26,col=a=>`<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">${a.join('')}</div>`;return W(w,0,K.hero(1)+`<div style="display:flex;gap:6px;align-items:flex-start">${col([K.ix(i),K.rot('us',i),K.bar('us',i),K.fac(i),K.next(i)])}${col([K.mood(i),K.rot('kr',i),K.bar('kr',i),K.stock(i),K.ai(i),K.bot(i)])}</div>`)},
 p1:(m,w=364,H=589)=>{const {g,col,hero,box,why}=kit(m),i=w-40;return W(w,H,hero('','',`<h1>${o.title}</h1><p>${h(T.lead[0])}</p>`)
  +box(g(C.index(o,i,112))+`<div class="div" style="margin:7px 0"></div>`+g(C.mood(o,i,62)),'flex:none')
  +box(col((k,n,c)=>g(C.slopeMini(o,k,c,80,1,n+' 테마 순위 이동')),18,i)+`<div>${N.map(([k,n])=>`<p class="t" style="margin-top:4px"><span class="l">${n}</span>${h(T['rot_'+k].all)}</p>`).join('')}</div>`,'flex:1')
  +box(`<p class="t" style="margin:0"><span class="l" style="color:inherit">다음 주 볼 것</span>${h(`**${T.watch.h}**`)}</p>`,'flex:none'))},
 p2:(m,w=364,H=589)=>{const {K,g,col,hero,box}=kit(m),i=w-40,u=o.th.us,k=o.th.kr,c=(i-18)/2,ln=(x)=>`<div><p class="nm" style="font-size:12px"><span class="ell">${x.n} 20일</span></p>${g(C.line(x,c,32))}</div>`,st=x=>`<div><p class="nm" style="font-size:12.5px"><span class="ell">${x.n}</span><span class="${cn(x.r)}">${P(x.r)}</span></p>${g(C.candle(x,o.from,c,36))}<p class="sm ell" style="margin-top:2px">${x.why?(x.k==='near'?'가능한 해석 · ':'언론 · ')+`<b>${x.why}</b>`:'뚜렷한 이유 확인 안 됨'}</p></div>`;
  return W(w,H,hero('2 / 3','테마와 종목')+box(col((q,n,cc)=>g(C.barsMini(o,q,cc,154,1,n+' 강세·약세 TOP 3')),18,i)+`<div class="two" style="gap:18px;margin-top:6px">${ln(u.up[0])}${ln(k.up[0])}</div>`,'flex:none')
  +box(`<div class="two" style="gap:18px">${st(K.rep(u.su))}${st(K.rep(k.su))}</div><div class="two" style="gap:18px;margin-top:5px">${st(K.rep(u.sd))}${st(K.rep(k.sd))}</div>`,'flex:none')
  +box(`<p class="t" style="margin:0">${h(T.bar_us)}</p><p class="t" style="margin:0"><span class="l" style="color:inherit">볼 것</span>${h(T.barSee_us)}</p>`,'flex:1;justify-content:space-evenly'))},
 p3:(m,w=364,H=589)=>{const {K,g,hero,box}=kit(m),i=w-40,c=(i-18)/2,li=(L,cl,n)=>`<div><p class="nm ${cl}" style="font-size:12px">${n}</p>${L.slice(0,3).map(x=>`<p style="font-size:12.5px;line-height:1.42" class="ell">${x[2]}</p>`).join('')||'<p class="sub">뚜렷한 것 없음</p>'}</div>`;
  return W(w,H,hero('3 / 3','긍정·주의와 다음 주')+box(g(C.factors(o,i,113))+`<div class="two" style="gap:18px;margin-top:7px">${li(T.good,'pos','긍정 요인')}${li(T.bad,'cau','주의 요인')}</div>`,'flex:none')
  +box(`<div class="two" style="gap:18px"><div><p class="nm" style="margin-bottom:3px">AI 관찰 테마<span class="sub">${o.ai.sig?'정식 픽':'정식 픽 없음'}</span></p>${g(C.aiMini(o,c,92))}</div><div><p class="nm" style="margin-bottom:3px">로봇<span class="sub">${T.audit.includes('이상 없음')?'이상 없음':'확인 필요'}</span></p>${g(C.bots(o,c,92,.88))}</div></div>`,'flex:none')
  +box(g(C.week(o,i,61))+`<div><p class="t">${h(T.watch.s)}</p><p class="t"><span class="l" style="color:inherit">볼 것</span>${h(T.ixSee)}</p></div>`,'flex:1'))},
 large:(m,w=364,H=382)=>{const {g,col,hero,box,why}=kit(m),i=w-40;return W(w,H,hero('','',`<h1 style="font-size:18px;margin-top:2px">${o.title}</h1><p style="margin-top:1px;font-size:12.5px" class="ell">${T.causes.slice(0,2).map(x=>`<b>${x}</b>`).join(' · ')}</p>`)
  +box(g(C.index(o,i,98)),'flex:none;padding:9px 13px')
  +box(col((k,n,c)=>g(C.slopeMini(o,k,c,70,1,n+' 테마 순위 이동')),18,i)+`<div>${N.map(([k,n])=>`<p class="t ell" style="margin-top:3px"><span class="l">${n}</span>${h(T['rot_'+k].why)}</p>`).join('')}<p class="t ell" style="margin-top:3px"><span class="l" style="color:inherit">볼 것</span>${h(`**${T.watch.h}**`)}</p></div>`,'flex:1;padding:9px 13px 8px'))},
 medium:(m,w=364,H=170)=>{const {g,col,box}=kit(m),i=w-38;return W(w,H,`<div class="hero" style="padding:7px 13px;border-radius:19px"><div class="k"><b style="font-size:15px;color:#fff;font-weight:700;letter-spacing:-.035em">${o.title}</b><span>주간 ${C.md(o.from)}~${C.md(o.to)}</span></div><p class="ell" style="margin-top:1px;font-size:12px">${T.causes.slice(0,2).map(x=>x.replace(/^연준의 |^국제/,'')).join(' · ')}</p></div>`
  +`<section class="c" style="flex:1;padding:8px 12px;display:flex;gap:14px"><div style="flex:none">${g(C.ixMini(o,134,84))}</div><div style="width:1px;background:currentColor;opacity:.1"></div><div style="flex:1">${g(C.lead2(o,i-134-29,84))}</div></section>`)},
 small:(m,w=170,H=170)=>{const {g}=kit(m),[k,n]=top();return W(w,H,`<div class="hero" style="padding:8px 12px 9px;border-radius:19px"><div class="k" style="font-size:10.5px"><span>주간 브리핑</span><span>${C.md(o.from)}~${C.md(o.to)}</span></div><p style="margin-top:2px;font-size:14.5px;font-weight:700;color:#fff;letter-spacing:-.04em" class="ell">${o.title}</p></div><section class="c" style="flex:1;padding:8px 11px">${g(C.hop(o,k,w-36,80,1,n))}</section>`)},
};
// 홈 화면에 놓인 모습: 왼쪽 갤럭시(안에서 밀어 봄), 오른쪽 아이폰
L.g1=m=>{const K=mk(m),w=364,i=w-40;return W(w,620,`<div style="flex:none">${K.hero(1)}</div>`+[K.ix(i),K.mood(i),K.rot('us',i)].map(x=>x.replace('<section class="c','<section style="flex:none" class="c')).join(''))};
const three=(a,b,c)=>m=>{const K=mk(m),w=364,i=w-26;return `<div style="width:${w}px;display:flex;flex-direction:column;gap:6px">${[a,b,c].flat().map(f=>f(K,i)).join('')}</div>`};
L.a1=three([K=>K.hero(1),(K,i)=>K.ix(i),(K,i)=>K.mood(i),(K,i)=>K.rot('us',i)],[],[]);L.a2=three([(K,i)=>K.rot('kr',i),(K,i)=>K.bar('us',i),(K,i)=>K.bar('kr',i)],[],[]);L.a3=three([(K,i)=>K.stock(i),(K,i)=>K.fac(i)],[],[]);L.a4=three([(K,i)=>K.ai(i),(K,i)=>K.next(i),(K,i)=>K.bot(i)],[],[]);
for(const[k,a,b]of[['p1',338,545],['p2',338,545],['p3',338,545],['large',338,354],['medium',338,158],['small',158,158]]){const d=k==='small'?170:364,z=a/d;L[k+'s']=m=>`<div style="zoom:${z}">${L[k](m,d,Math.floor(b/z))}</div>`}
module.exports=L;
