import os,sys
from PIL import Image
SP=os.environ['SP']; sys.path.insert(0,SP+'/pz'); from lay import lay
C=SP+'/hold/cap/'; O=SP+'/hold/out/'; T=O+'t/'; os.makedirs(T,exist_ok=True)
def parts(f,n,tag):
    "카드 사이 빈 줄에서만 자른다"
    i=Image.open(C+f).convert('RGB'); W,H=i.size; px=i.load(); xs=range(40,W-40,7)
    def blank(y): c=px[2,y]; return all(sum(abs(px[x,y][k]-c[k]) for k in range(3))<9 for x in xs)
    B=[y for y in range(130,H) if blank(y)]; cuts=[0]
    for k in range(1,n):
        t=H*k//n; cuts.append(min(B,key=lambda y:abs(y-t)))
    cuts.append(H); out=[]
    for k in range(n):
        p=f'{T}{tag}{k}.png'; i.crop((0,cuts[k],W,cuts[k+1])).save(p); out.append(p)
    print(f,H,cuts); return out
a=parts('phone-NVDA.png',4,'a'); e='예시 평단 $168.56 · 30주'
lay(O+'보유전략1-목록과첫화면.png',[(C+'m-list-390.png','내 보유종목','고점판독 옆에 보유 전략 탭'),(a[0],'종목을 누르면',e),(a[1],'과거 회복 · 지금 상태','과거 통계와 지금 값을 나눠 적어요')])
lay(O+'보유전략2-방법비교와계산.png',[(a[2],'대응 방법 비교','과거 성적만 · 검증 통과 0개'),(a[3],'미리 계산해 보기','바꾸는 즉시 다시 계산')])
lay(O+'보유전략3-팔기와모의주문.png',[(C+'m-stop-390.png','나눠 팔기','가격을 고르면 그래프 선도 움직여요'),(C+'m-mini-390.png','작은 그래프 고정','크게 · 숨기기'),(C+'m-ask-390.png','저장 전 확인','한 번 더 눌러야 저장돼요'),(C+'m-po-390.png','추가매수는 모의주문으로','가격과 수량이 채워져요')])
d=parts('dark-SOXL.png',4,'d'); s=parts('save-NVDA.png',4,'s')
lay(O+'보유전략4-다크와절전.png',[(d[0],'다크 · 3배 ETF','예시 평단 $58 · 100주'),(d[2],'다크 · 방법 비교','종목군마다 숫자가 달라요'),(s[3],'절전모드','같은 구성')])
f=parts('fold-000660_KS.png',4,'f')
lay(O+'보유전략5-접은폴드.png',[(f[0],'접은 폴드','예시 평단 156만원 · 5주'),(f[1],'아래로','과거 회복 · 지금 상태'),(f[3],'미리 계산해 보기','국내 주식은 원화로')])
lay(O+'보유전략6-폴드펼침.png',[(C+'v-open-1.png','폴드 펼침 · 처음','두 줄로 나눠요'),(C+'v-open-3.png','폴드 펼침 · 계산할 때','그래프가 왼쪽에 계속 보여요')])
lay(O+'보유전략7-PC.png',[(C+'v-pc-3.png','PC','왼쪽 그래프 · 오른쪽 계산')])
