// 주간 브리핑 위젯 시안 — node mock.js <이름> <light|dark>  (실제 발행 자료만)
const fs=require('fs'),path=require('path'),C=require('/home/user/stock-signals/widget/brief/core.js'),{svg,PAL}=require('./svg.js');
const R=f=>JSON.parse(fs.readFileSync('/home/user/stock-signals/backtest/'+f)),id=process.env.ID||'2027-01-02';
const o=C.brief(R(`weekly/wr-${id}.json`),R(`weekly/wx-${id}.json`),R(`weekly/wv-${id}.json`),R(`weekly/ra-${id}.json`),R('fear_greed.json').cnn_days),T=o.t;
const F='/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad/wg/font/package/dist/public/static/alternative/Pretendard-',face=[['Regular',400],['Medium',500],['SemiBold',600],['Bold',700]].map(([n,w])=>`@font-face{font-family:P;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(F+n+'.ttf').toString('base64')})}`).join('');
const h=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
const css=m=>{const p=PAL[m];return `*{box-sizing:border-box;margin:0}body{font-family:P,sans-serif;letter-spacing:-.022em;background:${process.env.BG||(m==='dark'?'#0A0E15':'#9FB0C8')};padding:14px;width:max-content;-webkit-font-smoothing:antialiased;font-size:13px;line-height:1.45;color:${p.ink}}
.w{background:${p.box};border-radius:26px;padding:7px;display:flex;flex-direction:column;gap:6px;overflow:hidden;position:relative}
.hero{background:linear-gradient(100deg,#1D2B4B,#2A4F94);border-radius:19px;color:#fff;padding:12px 14px}.hero .k{display:flex;justify-content:space-between;font-size:11.5px;color:#C3D3EE;font-weight:500;align-items:center}.hero h1{font-size:20px;line-height:1.25;font-weight:700;margin-top:3px;letter-spacing:-.035em}.hero p{color:#E3EBF9;margin-top:5px;font-size:13px;line-height:1.45}.hero p b{color:#fff;font-weight:700}
.c{background:${p.tile};border-radius:18px;padding:12px 13px;overflow:hidden}.c h2{font-size:14px;font-weight:700;letter-spacing:-.03em;display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;line-height:1.3}.c h2 i{font-style:normal;font-size:10.5px;font-weight:500;color:${p.sub};letter-spacing:-.02em}
.g{display:block;flex:none}.t{margin-top:8px;color:${p.ink}}.t b{font-weight:700}.t+.t{margin-top:4px}.t .l{color:${p.sub};font-weight:600;font-size:11.5px;margin-right:5px}
.s{margin-top:8px;background:${p.well};border-radius:11px;padding:7px 10px;font-size:12.5px;line-height:1.42;color:${p.ink2}}.s em{font-style:normal;font-weight:700;color:${p.blue};margin-right:6px}
.two{display:flex;gap:10px}.two>div{flex:1;min-width:0}.sub{font-size:11.5px;color:${p.sub};font-weight:500}.nm{font-weight:700;font-size:13px;display:flex;justify-content:space-between;letter-spacing:-.03em;gap:4px}.up{color:${p.up}}.dn{color:${p.dn}}.pos{color:${p.pos}}.cau{color:${p.cau}}.sm{font-size:11.5px;line-height:1.38;color:${p.ink2};margin-top:4px}
.li{display:flex;gap:7px;font-size:12.5px;line-height:1.42;margin-top:3px}.li span{color:${p.sub};font-weight:600;flex:none;width:52px;font-size:11.5px;line-height:1.55}.div{height:1px;background:${p.line};margin:10px 0}
.ell{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`};
module.exports={C,o,T,h,svg,PAL,css,face,fs};
