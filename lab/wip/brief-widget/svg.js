// 그림 목록 → SVG (시안용). 안드로이드 Canvas·아이폰 DrawContext가 같은 목록을 그린다
const PAL={light:{box:'#E9EFF8',tile:'#FFFFFF',well:'#F1F5FB',ink:'#191F28',ink2:'#434E5C',sub:'#6B7684',sub2:'#434E5C',faint:'#8B95A3',faint2:'#B9C3D0',line:'#E3E9F1',track:'#E4E9F1',up:'#E5484D',dn:'#2F6FED',flat:'#A9B4C2',pos:'#1B7F55',cau:'#C9502F',posbg:'#E4F4EC',caubg:'#FCEBE5',blue:'#3565B0'},
dark:{box:'#111823',tile:'#1F2937',well:'#273347',ink:'#F4F7FB',ink2:'#CBD3E0',sub:'#A3ADBE',sub2:'#CBD3E0',faint:'#8492A6',faint2:'#566378',line:'#33415A',track:'#35425A',up:'#FF7A7A',dn:'#7FAAFF',flat:'#64748B',pos:'#5CCB98',cau:'#F59A82',posbg:'#1F3D35',caubg:'#45302F',blue:'#A9D4FF'}};
const e=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'),f=v=>+v.toFixed(2);
exports.PAL=PAL;exports.TF={k:1,w:0,deep:0};const num=s=>/^[+−▲▼-]?[\d.,]+%?$/.test(s);
exports.svg=(c,mode)=>{const P=PAL[mode],k=n=>P[n]||n;return `<svg class="g" width="${c.w}" height="${c.h}" viewBox="0 0 ${c.w} ${c.h}">`+c.ops.map(o=>{switch(o[0]){
 case'l':return `<polyline points="${o[3].map(f).join(' ')}" fill="none" stroke="${k(o[1])}" stroke-width="${o[2]}" stroke-linecap="round" stroke-linejoin="round"/>`;
 case'p':return `<polygon points="${o[3].map(f).join(' ')}" fill="${k(o[1])}" opacity="${o[2]}"/>`;
 case'c':return `<circle cx="${f(o[2])}" cy="${f(o[3])}" r="${o[4]}" fill="${k(o[1])}"${o[5]?` stroke="${k(o[5])}" stroke-width="${o[6]}"`:''}/>`;
 case'r':return `<rect x="${f(o[2])}" y="${f(o[3])}" width="${f(o[4])}" height="${f(o[5])}" rx="${o[6]||0}" fill="${k(o[1])}"/>`;
 case'b':{const b=o[3].map(f);return `<path d="M${b[0]} ${b[1]}C${b.slice(2).join(' ')}" fill="none" stroke="${k(o[1])}" stroke-width="${o[2]}" stroke-linecap="round"/>`}
 case't':{const q=exports.TF,z=o[5]*(q.k>1?(num(o[2])||o[6]>=700?q.k:1+(q.k-1)/2):1),c=q.deep&&(o[1]==='sub')?'sub2':o[1],w=Math.min(700,o[6]+q.w);return `<text x="${f(o[3])}" y="${f(o[4]+z*.36)}" font-size="${f(z)}" font-weight="${w}" fill="${k(c)}" text-anchor="${['start','middle','end'][o[7]||0]}">${e(o[2])}</text>`}}}).join('')+'</svg>'};
