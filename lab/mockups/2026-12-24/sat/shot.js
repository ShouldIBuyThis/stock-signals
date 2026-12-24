// 위성 대시보드 시안 렌더: node shot.js [케이스...] — 외부 차단, NASA 지도 서버는 저장해 둔 실제 응답으로 대신
const B=require('../hp/base'),fs=require('fs'),SP=__dirname+'/../',ROOT='/home/user/stock-signals',H={'access-control-allow-origin':'*'};
const DOM="<Domains xmlns:ows='http://www.opengis.net/ows/1.1'><SpaceDomain><BoundingBox crs='urn:ogc:def:crs:OGC:2:84' miny='-90' minx='-180' maxy='90' maxx='180'/></SpaceDomain><DimensionDomain><ows:Identifier>time</ows:Identifier><Domain>2018-01-05/2026-12-22/P1D</Domain><Size>1</Size></DimensionDomain></Domains>";
const SITE={'35.240':'ulsan','36.850':'pt','34.630':'ys','24.550':'hc','30.380':'ysn','31.100':'perm','51.680':'rot'};
const CASES={phone:{w:390,h:844,dsf:2},dark:{w:390,h:844,dark:1,dsf:2},fold:{w:344,h:882,dsf:2},open:{w:690,h:829,dsf:2},pc:{w:1280,h:900,dsf:1},pcdark:{w:1280,h:900,dsf:1,dark:1}};
const TH=process.env.TH||'steel';
(async()=>{const want=process.argv.slice(2).length?process.argv.slice(2):Object.keys(CASES),out=[];
for(const name of want){const o=CASES[name],req=[],seen=[];
  const {p,err,miss,bytes}=await B.open({root:ROOT,w:o.w,h:o.h,dark:o.dark,mode:'pro',tab:'econ',wait:3000,dsf:o.dsf,ls:{ec_mode:'pro'},over:{'econ.js':SP+'sx/econ.js','backtest/sat_zones.json':SP+'sx/sat_zones.json'}});
  p.on('request',r=>{if(/sat_zones/.test(r.url()))seen.push(Date.now())});
  await p.route(/gibs\.earthdata\.nasa\.gov/,r=>{const u=r.request().url();req.push(u);if(/all\.xml/.test(u))return r.fulfill({headers:H,contentType:'text/xml',body:DOM});
    const t=(u.match(/TIME=([\d-]+)/)||[])[1],b=(u.match(/BBOX=([\d.-]+)/)||[])[1],k=SITE[b];if(!k)return r.fulfill({headers:H,contentType:'image/jpeg',body:Buffer.alloc(996,1)});
    r.fulfill({headers:{...H,'cache-control':'no-store'},contentType:'image/jpeg',body:fs.readFileSync(SP+'sat/'+(k==='ulsan'?(t==='2026-12-22'?'s0.jpg':'s1.jpg'):'site-'+k+'.jpg'))})});
  const before={sz:'backtest/sat_zones.json' in bytes,gibs:req.length};
  await p.evaluate(()=>document.querySelector('#ec-t-sat > summary').click());await p.waitForTimeout(1500);
  const tap=async a=>{await p.evaluate(a=>document.querySelector('#ec-t-sat [data-ec="'+a+'"]').click(),a);await p.waitForTimeout(500)};
  await tap('sx:'+TH);
  const st=()=>p.evaluate(()=>{const n=document.querySelector('#ec-t-sat'),R=e=>e.getBoundingClientRect(),W=innerWidth,bad=[];n.querySelectorAll('*').forEach(e=>{const b=R(e);if(b.width&&(b.right>W+1||b.left<-1)&&!e.closest('.sx-tw')&&!e.closest('svg'))bad.push(e.className||e.tagName)});
    const lb=[...n.querySelectorAll('.sx-m .lb')].map(e=>R(e)),ov=[];for(let i=0;i<lb.length;i++)for(let j=i+1;j<lb.length;j++){const a=lb[i],b=lb[j];if(a.left<b.right&&b.left<a.right&&a.top<b.bottom-1&&b.top<a.bottom-1)ov.push(i+'-'+j)}
    const sv=n.querySelector('.sx-m svg'),sb=sv?R(sv):null,outl=lb.filter(b=>sb&&(b.left<sb.left-1||b.right>sb.right+1)).length;
    return{cards:n.querySelectorAll('.sx-c').length,cols:getComputedStyle(n.querySelector('.sx-cs')).gridTemplateColumns.split(' ').length,rows:n.querySelectorAll('.sx-r').length,pts:n.querySelectorAll('.sx-m .pt').length,labelOverlap:ov,labelOut:outl,chart:!!n.querySelector('.sx-g .ln'),tbl:n.querySelectorAll('.sx-t tbody tr').length,imgs:n.querySelectorAll('.ep-sav img').length,bad:[...new Set(bad)].slice(0,6),over:document.documentElement.scrollWidth-W,tiles:[...n.querySelectorAll('.sx-st b')].map(e=>e.innerText).join('/')}});
  const s1=await st();
  await p.evaluate(()=>{document.querySelectorAll('body *').forEach(e=>{if(getComputedStyle(e).position==='fixed')e.style.visibility='hidden'});document.querySelector('#ec-t-sat').scrollIntoView({block:'start'})});await p.waitForTimeout(200);
  const el=await p.$('#ec-t-sat');await el.screenshot({path:SP+'sx/sx-'+name+'-'+TH+'.png'});
  let line=name+' 펼치기 전 '+JSON.stringify(before)+' 뒤 sz='+('backtest/sat_zones.json' in bytes)+'('+(bytes['backtest/sat_zones.json']||0)+'B) gibs='+req.length+' '+JSON.stringify(s1);
  if(name==='phone'||name==='pc'){await tap('more:sxm');await tap('more:sxp');await p.waitForTimeout(1800);const s2=await st();const el2=await p.$('#ec-t-sat');await el2.screenshot({path:SP+'sx/sx-'+name+'-'+TH+'-open.png'});line+='\n   펼침: gibs='+req.length+' imgs='+s2.imgs+' over='+s2.over+' bad='+JSON.stringify(s2.bad)}
  out.push(line+' err '+JSON.stringify(err)+' miss '+miss.slice(0,3));await p.context().close()}
console.log(out.join('\n'));await B.close()})().catch(e=>{console.error(String(e).slice(0,700));process.exit(1)});
