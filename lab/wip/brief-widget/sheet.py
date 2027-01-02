import sys
from PIL import Image,ImageDraw,ImageFont
F='/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad/wg/font/package/dist/public/static/alternative/Pretendard-'
def sheet(out,title,rows,bg='#DDE5F1',ink='#191F28'):
    """rows = [[(파일,설명)]] — 같은 줄은 나란히"""
    R=[];W=0
    for r in rows:
        L=[(Image.open(f).convert('RGB'),c) for f,c in r]; w=sum(i.width for i,_ in L)+24*(len(L)-1); W=max(W,w); R.append((L,w,max(i.height for i,_ in L)))
    W+=64; H=(108 if title else 24)+sum(h+62 for _,_,h in R)+12
    o=Image.new('RGB',(W,H),bg);d=ImageDraw.Draw(o)
    if title: d.text((32,30),title,font=ImageFont.truetype(F+'Bold.ttf',42),fill=ink)
    y=100 if title else 20
    for L,w,h in R:
        x=32
        for i,c in L:
            d.text((x+8,y+8),c,font=ImageFont.truetype(F+'SemiBold.ttf',27),fill='#4E5968' if ink=='#191F28' else '#A3ADBE'); o.paste(i,(x,y+50)); x+=i.width+24
        y+=h+62
    o.save(out); print(out,o.size)
