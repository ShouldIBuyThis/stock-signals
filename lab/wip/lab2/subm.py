import os,sys
from PIL import Image
SP=os.environ['SP']; sys.path.insert(0,SP+'/pz'); from lay import lay
C=SP+'/lab/c/'; B=SP+'/lab/b/'; O=SP+'/lab/out/'; T=O+'t/'; os.makedirs(T,exist_ok=True)
BG={'dark':None,'save':None}
def cut(f,a,b,n):
    i=Image.open(f).convert('RGB'); i.crop((0,a,i.width,min(b,i.height))).save(T+n); return T+n
P=C+'phone/'
H=3300
lay(O+'실험실1-로봇목록.png',[(cut(B+'list.png',0,H,'a.png'),'지금 사이트','로봇 목록'),(cut(P+'1-list.png',0,H,'b.png'),'시안','3탭 · 같은 크기의 프로필 카드'),(cut(P+'1-list.png',H,2*H,'c.png'),'시안 · 아래로','로봇마다 똑같은 칸')])
lay(O+'실험실2-카드펼치기.png',[(cut(P+'2-r3-per.png',0,H,'d.png'),'성과','기간별 수익과 계좌 흐름'),(cut(P+'2-r3-how.png',0,H,'e.png'),'매매 방법','언제 사고 언제 파는지'),(cut(P+'2-r3-num.png',0,H,'f.png'),'위험 · 표본','거래 수와 최대 낙폭')])
lay(O+'실험실3-교차신호로봇.png',[(P+'2-x4-how.png','교차신호 로봇','어떤 신호가 겹쳤나'),(P+'2-x4-reg.png','잘 맞은 종목','종목군 · 시장 상황별'),(P+'2-x4-num.png','검증 결과','과거 연구 그대로 · 통과 못 한 것도 표시')])
lay(O+'실험실4-전략연구실.png',[(P+'3-all.png','전략 연구실','목록 맨 아래에 접혀 있어요'),(P+'3-al.png','자금 배분','기존 연구 그대로'),(P+'3-duel.png','기간 대결','로봇끼리 같은 기간 비교')])
lay(O+'실험실5-자동모의매매.png',[(P+'4-auto-form.png','[자동] 시작 전 확인','로봇 · 금액 · 조건 · 네 가지 확인'),(P+'6-auto-run.png','예시 화면','12/24에 500만 원으로 시작했다면'),(P+'8-auto-no.png','기록 없는 로봇','시작할 수 없다고 알려요')])
lay(O+'실험실6-수동모의주문.png',[(P+'h-hold.png','[수동] 보유 중','예시 주문 · 실제 가격으로 계산'),(P+'h-wait.png','매수 대기','수정 · 취소'),(P+'h-done.png','거래 완료','익절 · 손절 · 미체결')])
lay(O+'실험실7-다크와폴드.png',[(cut(C+'dark/1-list.png',0,2400,'g.png'),'다크','로봇 목록'),(C+'save/6-auto-run.png','절전모드','자동 모의매매'),(cut(C+'fold/1-list.png',0,2400,'h.png'),'접은 폴드','로봇 목록')])
lay(O+'실험실8-폴드펼침과PC.png',[(cut(C+'open/1-list.png',0,2300,'i.png'),'폴드 펼침','카드 두 줄'),(cut(C+'pc/1-list.png',0,2300,'j.png'),'PC','카드 두 줄')])
