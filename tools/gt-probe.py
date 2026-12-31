import re,urllib.request,json
UA={'User-Agent':'Mozilla/5.0 (research script)'}
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40); return r.status,r.read()
    except Exception as e: return str(e)[:80],b''
s,rb=get('https://www.matteoiacoviello.com/robots.txt'); print('robots',s,rb[:300])
s,b=get('https://www.matteoiacoviello.com/gpr.htm'); h=b.decode('latin1'); print(s,len(h))
for m in re.finditer(r'href="([^"]+)"',h):
    u=m.group(1)
    if re.search('gpr|archive|vintage|dropbox|drive',u,re.I): print(u)
i=h.lower().find('vintage'); print(re.sub(r'<[^>]+>',' ',h[max(0,i-600):i+500]))
