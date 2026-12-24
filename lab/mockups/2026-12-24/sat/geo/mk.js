// Natural Earth(공개 도메인) 육지 50m → 동아시아 창의 단순화한 SVG 경로. 화면 좌표: x=(lon-L0)*KX, y=(LA1-lat)*KY
const fs=require('fs'),t=JSON.parse(fs.readFileSync(__dirname+'/package/land-50m.json'));
const [sx,sy]=t.transform.scale,[tx,ty]=t.transform.translate;
const arcs=t.arcs.map(a=>{let x=0,y=0;return a.map(p=>{x+=p[0];y+=p[1];return[x*sx+tx,y*sy+ty]})});
const ring=ix=>{let o=[];ix.forEach(i=>{let a=i<0?arcs[~i].slice().reverse():arcs[i];o=o.concat(o.length?a.slice(1):a)});return o};
const g=t.objects.land,polys=[];(g.geometries||[g]).forEach(G=>{(G.type==='Polygon'?[G.arcs]:G.arcs).forEach(P=>polys.push(P.map(ring)))});
const L0=108,L1=132,A0=20,A1=42,W=300,KX=W/(L1-L0)*Math.cos(31*Math.PI/180)/Math.cos(31*Math.PI/180),H=Math.round(W*(A1-A0)/((L1-L0)*Math.cos(31*Math.PI/180)));
const X=l=>(l-L0)/(L1-L0)*W,Y=a=>(A1-a)/(A1-A0)*H;let d='',n=0;
polys.forEach(P=>P.forEach(r=>{if(!r.some(p=>p[0]>L0-3&&p[0]<L1+3&&p[1]>A0-3&&p[1]<A1+3))return;
  const q=r.map(p=>[Math.max(-20,Math.min(W+20,X(p[0]))),Math.max(-20,Math.min(H+20,Y(p[1])))]),o=[];
  q.forEach(p=>{const a=[Math.round(p[0]*2)/2,Math.round(p[1]*2)/2],b=o[o.length-1];if(!b||Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])>=1.5)o.push(a)});
  if(o.length<4)return;const inb=o.filter(p=>p[0]>=0&&p[0]<=W&&p[1]>=0&&p[1]<=H).length;if(!inb)return;
  // 넓이가 아주 작은 섬은 뺀다
  let ar=0;for(let i=0;i<o.length;i++){const a=o[i],b=o[(i+1)%o.length];ar+=a[0]*b[1]-b[0]*a[1]}if(Math.abs(ar)/2<6)return;
  d+='M'+o.map(p=>p[0]+' '+p[1]).join('L')+'Z';n+=o.length}));
fs.writeFileSync(__dirname+'/eastasia.json',JSON.stringify({L0,L1,A0,A1,W,H,d}));console.log('점',n,'경로',d.length,'바이트 · 크기',W,'x',H);
