# mkd.py <고정한 실행 로그> <다시 뽑은 실행 로그> <저장할 파일>
import json,re,sys
def rd(f):
    t=open(f).read(); J=json.loads(re.search(r"^JSON<<(.*)>>$",t,re.M).group(1)); X=json.loads(re.search(r"^EX<<(.*)>>$",t,re.M).group(1))
    V=re.findall(r"^(단순|분할) (A\d) .*?1원당 합 ([+-][\d.]+)%p .*?\| 수익 개선 (통과|미통과) · 위험 개선 (통과|미통과)$",t,re.M); assert len(V)==10,len(V)
    n=[int(x) for x in re.search(r"뽑을 수 있는 종목 \[([\d, ]+)\]",t).group(1).split(",")]
    return J,X,V,sum(n)
J,X,V,n=rd(sys.argv[1]); J2,_,V2,n2=rd(sys.argv[2]); assert n==n2
o={"note":"과거 시험(모의). 원장이 아니다 — tools/al-lab.py 결과","pool":n,"sum":{},"curve":{},"mix":{},"ex":X[-8:]}
for k,s in J["sum"].items():
    o["sum"][k]={a:s[a][:6] for a in ("ret","lo","hi","mdd","win","rr","pf","cash","n","worst","beat500")}; o["curve"][k]=[[round(v,3) for v in r] for r in J["curve"][k]]; o["mix"][k]=J["mix"][k+"|정액 500"]
    o.setdefault("beat2",{})[k]=J2["sum"][k]["beat500"][:6]
o["test"]={m:[[(a[3]=="통과")+(b[3]=="통과"),(a[4]=="통과")+(b[4]=="통과")] for a,b in zip(V,V2) if a[0]==m] for m in ("단순","분할")}
o["won"]={m:[[float(a[2]),float(b[2])] for a,b in zip(V,V2) if a[0]==m] for m in ("단순","분할")}
json.dump(o,open(sys.argv[3],"w"),ensure_ascii=False,separators=(",",":")); print(len(json.dumps(o,ensure_ascii=False)),o["test"],o["won"])
