#!/usr/bin/env python3
"""위성 대시보드(산업권 대기 변화) 영어 사전 항목을 i18n-en2.js에 넣는다 — 한 번 돌리는 도구(이미 있는 키는 건너뛴다).
키의 숫자는 번역기가 '#'로 바꿔 맞춘다. 값의 {n}은 원문 n번째 숫자."""
import json, itertools, sys
ROOT = "/home/user/stock-signals/"
d = json.load(open(ROOT + "backtest/sat_zones.json", encoding="utf-8"))
ZN = {"상하이 바오산(바오스틸)": "Baoshan, Shanghai (Baosteel)", "상하이 장장(SMIC·화훙)": "Zhangjiang, Shanghai (SMIC, Hua Hong)", "상하이 린강(테슬라)": "Lingang, Shanghai (Tesla)",
      "상하이 양산항": "Yangshan Port, Shanghai", "쑤저우 공업원구": "Suzhou Industrial Park", "쿤산": "Kunshan", "상하이 쉬후이(대조)": "Xuhui, Shanghai (control)",
      "선전 룽화(폭스콘)": "Longhua, Shenzhen (Foxconn)", "선전 핑산(BYD)": "Pingshan, Shenzhen (BYD)", "둥관 쑹산호(화웨이)": "Songshan Lake, Dongguan (Huawei)",
      "둥관 창안(OPPO·vivo)": "Chang'an, Dongguan (OPPO, vivo)", "선전 푸톈(대조)": "Futian, Shenzhen (control)", "허페이 공항경제구(CXMT)": "Hefei Airport Economic Zone (CXMT)",
      "허페이 수산(대조)": "Shushan, Hefei (control)", "탕산 차오페이뎬(서우강 징탕)": "Caofeidian, Tangshan (Shougang Jingtang)", "탕산 펑난(종헝)": "Fengnan, Tangshan (Zongheng)",
      "탕산 첸안(서우강)": "Qian'an, Tangshan (Shougang)", "탕산 러팅(대조)": "Laoting, Tangshan (control)", "닝더(CATL)": "Ningde (CATL)",
      "울산(조선·자동차·석유화학)": "Ulsan (shipbuilding, autos, petrochemicals)", "거제(한화오션·삼성중공업)": "Geoje (Hanwha Ocean, Samsung Heavy)", "포항(포스코)": "Pohang (POSCO)",
      "부산 신항": "Busan New Port", "여수·광양(석유화학·제철)": "Yeosu–Gwangyang (petrochemicals, steel)", "평택(삼성)": "Pyeongtaek (Samsung)", "화성·기흥(삼성)": "Hwaseong–Giheung (Samsung)",
      "이천(SK하이닉스)": "Icheon (SK hynix)", "대만 신주 과학단지": "Hsinchu Science Park, Taiwan", "대만 타이난 과학단지": "Tainan Science Park, Taiwan",
      "닝보 전하이·베이룬": "Zhenhai–Beilun, Ningbo", "로테르담 항만": "Port of Rotterdam", "미국 퍼미안 분지": "Permian Basin, U.S."}
REG = {"경기 남부(평택·화성·이천)": "Southern Gyeonggi (Pyeongtaek, Hwaseong, Icheon)", "닝더": "Ningde", "닝보": "Ningbo", "대만 남부": "Southern Taiwan", "대만 북부": "Northern Taiwan",
       "로테르담": "Rotterdam", "상하이·쑤저우": "Shanghai–Suzhou", "선전·둥관": "Shenzhen–Dongguan", "여수·광양": "Yeosu–Gwangyang", "탕산": "Tangshan", "퍼미안": "Permian",
       "한국 동남(울산·포항·거제·부산)": "Southeast Korea (Ulsan, Pohang, Geoje, Busan)", "허페이": "Hefei"}
IND = {"D램": "DRAM", "노트북·PCB": "Laptops, PCBs", "농촌·군 소재지": "Rural county seat", "반도체": "Semiconductors", "반도체 후공정·전자": "Chip packaging, electronics", "배터리": "Batteries",
       "석유화학·철강": "Petrochemicals, steel", "석유화학·항만": "Petrochemicals, port", "셰일 유전": "Shale oil field", "전기차": "EVs", "전기차·배터리": "EVs, batteries",
       "전자 조립": "Electronics assembly", "조선": "Shipbuilding", "조선·자동차·석유화학": "Shipbuilding, autos, petrochemicals", "주거·상업": "Residential, commercial", "철강": "Steel",
       "컨테이너 항만": "Container port", "통신·전자": "Telecom, electronics", "항만·정유": "Port, refining", "휴대폰": "Mobile phones"}
TH = {"반도체": "Semiconductors", "배터리": "Batteries", "자동차": "Autos", "조선": "Shipbuilding", "철강": "Steel", "석유화학": "Petrochemicals", "해운·항만": "Shipping & ports",
      "전자 조립": "Electronics assembly", "원유 생산": "Crude oil production"}
THL = {"반도체": "semiconductor", "배터리": "battery", "자동차": "auto", "조선": "shipbuilding", "철강": "steel", "석유화학": "petrochemical", "해운·항만": "shipping & port",
       "전자 조립": "electronics-assembly", "원유 생산": "crude-oil"}
FITK = {"high": "연료를 많이 태우는 업종이라 이 수치에 잘 드러나요.", "mid": "선박·차량·설비 배출이 섞여 있어요.", "low": "공장 자체 배출이 적어서, 이 수치는 공장보다 주변 도시·교통 활동에 가까워요."}
FITE = {"high": "This is a fuel-heavy industry, so it shows up well in this measure.", "mid": "Emissions from ships, vehicles and equipment are mixed in.",
        "low": "The plants themselves emit little, so this reflects nearby city and traffic activity more than the plants."}
short = lambda s: s.split("(")[0]
E = {}
for k in d["zones"].values():
    assert k["name"] in ZN and k["reg"] in REG and k["ind"] in IND, k["name"]
for t in d["themes"]:
    assert t["name"] in TH, t["name"]
E.update(ZN); E.update({short(k): short(v).strip() for k, v in ZN.items()}); E.update(REG); E.update(IND); E.update(TH)
for z in d["zones"].values():
    n, e = z["name"], ZN[z["name"]]
    E[f"{z['ind']} · {z['reg']} · 유효 41일/90일"] = f"{IND[z['ind']]} · {REG[z['reg']]} · {{0}} of {{1}} days valid"
    E[f"{short(n)} 12건"] = f"{short(e).strip()} {{0}}"
for t in d["themes"]:
    n = t["name"]
    E[f"{n} — 변화 감지 지도와 지역별 수치"] = f"{TH[n]} — change map and figures by zone"
    for na in (False, True):
        E[f"{n} 6곳 가운데 평년보다 높음 0곳, 범위 안 6곳, 낮음 0곳{', 판정 불가 1곳' if na else ''}이에요. {FITK[t['fit']]} 농도는 바람·기온·교통량에도 움직이니 공장 가동률이나 생산량으로 읽으면 안 돼요."] = \
            f"Of {{0}} {THL[n]} zones: {{1}} above normal, {{2}} within range, {{3}} below{', {4} not rated' if na else ''}. {FITE[t['fit']]} Concentration also moves with wind, temperature and traffic, so do not read it as factory utilization or output."
parts = [("높음", "higher"), ("범위 안", "within range"), ("낮음", "lower"), ("불가", "not rated")]
for r in range(1, 5):
    for c in itertools.combinations(parts, r):
        E["8곳 · " + " ".join(f"{k} 1" for k, _ in c)] = "{0} zones · " + ", ".join(f"{{{i + 1}}} {e}" for i, (_, e) in enumerate(c))
E.update({
 "산업권별 대기 변화, 평년 대비, 관측 지도": "Air changes by industrial zone, vs. normal, satellite maps",
 "산업권 대기 변화": "Air changes over industrial zones",
 "위성이 잰 이산화질소(NO₂, 연료를 태울 때 나오는 기체)가": "For satellite-measured nitrogen dioxide (NO₂, a gas released when fuel burns), we compare",
 "주변 권역보다 얼마나 짙은지": "how much denser it is than the surrounding region",
 "를 지난 해들의 같은 90일과 비교했어요. 공장 가동률·생산량이 아니에요.": "against the same {0} days in past years. This is not factory utilization or output.",
 "12/15까지 90일 · 산업권 28곳 · 해마다 흔들리는 폭(±15%)을 넘어야 색을 칠해요": "{2} days through {0}/{1} · {3} industrial zones · colored only beyond the year-to-year swing (±{4}%)",
 "12/15까지 90일 · 산업권 28곳 · 해마다 흔들리는 폭(±—%)을 넘어야 색을 칠해요": "{2} days through {0}/{1} · {3} industrial zones · colored only beyond the year-to-year swing",
 "▲ 높음": "▲ Higher", "● 범위 안": "● Within range", "▼ 낮음": "▼ Lower", "판정 불가": "Not rated",
 "▲ 평년보다 높음": "▲ Above normal", "● 평년 범위 안": "● Within normal range", "▼ 평년보다 낮음": "▼ Below normal", "– 판정 불가": "– Not rated",
 "평년보다 높음": "Above normal", "평년 범위 안": "Within normal range", "평년보다 낮음": "Below normal", "범위 안": "Within range",
 "NO₂로 잘 보임": "Shows well in NO₂", "일부만 보임": "Partly visible", "참고만": "Reference only",
 "지도 밖": "Off the map", "주변의": "vs. surroundings:", "· 평년 1.40배 ·": "· normal {0}x ·", "평년": "Normal",
 "최근 90일 관측 없음": "No observations in the last {0} days",
 "유효 관측 3일 · 비교할 지난 해 2개 — 판정하기엔 부족해요": "{0} valid days · {1} past years to compare — not enough to rate",
 "2025년 같은 기간 1.49배": "Same period in {0}: {1}x",
 "가운데 선 = 평년 · 옅은 띠 = 해마다 흔들리는 폭 · 작은 눈금 = 지난 해들 · 큰 점 = 최근 90일": "Center line = normal · pale band = year-to-year swing · small ticks = past years · large dot = last {0} days",
 "이 사이트의 관련 테마": "Related themes on this site", "연결만 해 둔 것이고 테마 점수·순위에는 쓰지 않아요": "Linked for reference only; not used in theme scores or rankings",
 "달마다의 주변 대비 농도예요. 유효 관측이 4일 미만인 달은 비워 둬요. 지역 이름을 누르면 바뀌어요.": "Monthly concentration relative to surroundings. Months with fewer than {0} valid days are left blank. Tap a zone name to switch.",
 "2026-01 · 주변의 1.43배 · 유효 15일 · 지난 해 평균 1.49배": "{0}{1} · {2}x surroundings · {3} valid days · past-year average {4}x",
 "2026-01 · 주변의 1.43배 · 유효 15일": "{0}{1} · {2}x surroundings · {3} valid days",
 "지난 해들의 같은 달 범위와 평균(점선)": "Range and average (dotted) of the same month in past years", "최근 12개월": "Last {0} months",
 "월별로 그릴 만큼 유효한 관측이 없어요.": "Not enough valid observations to draw a monthly chart.",
 "원자료 변화율(참고)": "Raw change rates (reference)",
 "지역 상공 농도 자체의 변화예요. 날씨·바람에 크게 흔들려서 색을 칠하지 않아요.": "Change in the concentration over the zone itself. It swings a lot with weather and wind, so it is not colored.",
 "지역": "Zone", "전월": "MoM", "전년": "YoY", "평년(90일)": "vs normal ({0}d)",
 "전주 = 최근 7일 ÷ 그 앞 7일(유효 3일 이상), 전월·전년 = 최근 30일 ÷ 그 앞 30일·작년 같은 30일(유효 8일 이상). 구름 낀 날이 많으면 '부족'으로 둬요.":
   "WoW = last {0} days ÷ the {1} days before (at least {2} valid days); MoM and YoY = last {3} days ÷ the {4} days before / the same {5} days last year (at least {6} valid days). When too many days are cloudy it is left as 'too few'.",
 "보정 방법 · 교차검증 결과 · 다른 위성 자료": "Corrections · cross-check results · other satellite data",
 "보정·교차검증·다른 위성 자료 접기": "Hide corrections, cross-checks and other satellite data",
 "원본 위성 사진 보기(참고)": "View original satellite images (reference)", "원본 위성 사진 접기": "Hide original satellite images",
 "어떻게 보정했나요": "How it was corrected", "구름·눈": "Clouds & snow",
 "품질값 75 이상인 화소만 써요. 그런 화소가 지역 상자의 30%·5개에 못 미치는 날은 버려요.": "Only pixels with a quality value of {0} or higher are used. Days when such pixels cover less than {1}% of the zone box, or number fewer than {2}, are dropped.",
 "계절": "Season", "올해 90일을 지난 해들의 같은 달력 90일과만 비교해요.": "This year's {0} days are compared only with the same {1} calendar days in past years.",
 "날씨·처리 방식 변화": "Weather & processing changes",
 "지역 농도를 같은 날 주변 권역 농도로 나눠요. 바람·기온과 자료 처리 판 변경(030000 판이 11/8부터)처럼 함께 움직이는 요인이 덜어져요.":
   "The zone concentration is divided by the surrounding region's concentration on the same day. This removes factors that move together, such as wind, temperature and processor version changes (version {0} from {1}/{2}).",
 "결측": "Missing data",
 "최근 90일 유효일이 15일 미만이거나 비교할 지난 해가 3개 미만이면 '판정 불가'예요.": "If the last {0} days have fewer than {1} valid days, or there are fewer than {2} past years to compare, it is 'Not rated'.",
 "관측각": "Viewing angle", "따로 보정하지 않았어요. 품질값 기준으로 걸러진 만큼만 반영돼요.": "Not corrected separately. Only the filtering by quality value applies.",
 "대조 지역": "Control areas",
 "공장이 적은 대조 4곳: 상하이 쉬후이 −1%, 선전 푸톈 +2%, 허페이 수산 −5%, 탕산 러팅 −4%": "{0} control areas with few factories: Xuhui, Shanghai {1}%, Futian, Shenzhen {2}%, Shushan, Hefei {3}%, Laoting, Tangshan {4}%",
 "실제 산업 통계와 맞춰 본 결과": "Checked against actual industrial statistics",
 "2021-12부터 월별로 비교했어요. 일관되게 앞서는 관계는 확인되지 않았어요 — 그래서 점수·순위에 넣지 않아요.": "Compared monthly since {0}{1}. No consistent leading relationship was found — so it is not used in scores or rankings.",
 "위성 값": "Satellite value", "위성 1개월 먼저": "Satellite {0} month ahead",
 "중국 5권역 NO₂": "China, {0} regions NO₂", "중국 산업생산(세계은행)": "China industrial production (World Bank)", "중국 수출(세계은행)": "China exports (World Bank)",
 "구리 선물 전년비": "Copper futures YoY", "철강 4지역 ÷ 권역": "Steel, {0} zones ÷ region", "열연강판 선물 전년비": "Hot-rolled coil futures YoY", "철광석 선물 전년비": "Iron ore futures YoY",
 "철강·금속 3개월 뒤 수익률": "Steel & metals return {0} months later", "반도체 3개월 뒤 수익률": "Semiconductors return {0} months later", "2차전지·배터리 3개월 뒤 수익률": "Secondary batteries return {1} months later",
 "월별 전년 같은 달 대비 변화율끼리의 상관계수(−1~+1). 0.3 안팎은 약한 관계예요. 세계은행 중국 산업생산·수출 자료는 2026-07월까지예요.":
   "Correlation between monthly year-over-year change rates ({0} to {1}). Around {2} is a weak relationship. World Bank data on China's industrial production and exports runs through {3}{4}.",
 "다른 위성 자료": "Other satellite data", "야간 밝기(NASA Black Marble)": "Night brightness (NASA Black Marble)",
 "숫자 미확보 — 무료 Earthdata 계정 토큰이 있어야 해요. 공개 지도 그림은 밝기 숫자가 아니고 도심이 하얗게 포화돼 비교에 쓸 수 없어요.":
   "No numbers yet — a free Earthdata account token is required. The public map imagery is not brightness values, and city centers saturate to white, so it cannot be used for comparison.",
 "열원(NASA FIRMS)": "Heat sources (NASA FIRMS)",
 "최근 7일(2026-12-17~12-24) 열 감지(NOAA-20 위성):": "Heat detections in the last {0} days ({1}{2}{3}~{4}{5}, NOAA{6} satellite):",
 "나머지 지역은 2건 이하예요.": "All other zones had {0} or fewer.", "반도체·배터리·전자 조립 지역은 0~1건이에요.": "Semiconductor, battery and electronics-assembly zones had {0}–{1}.",
 "과거 자료는 무료 키가 필요해서 평년 비교는 아직 못 해요.": "Historical data needs a free key, so comparison with normal is not possible yet.",
 "기상(NASA POWER)": "Weather (NASA POWER)", "기온·풍속·강수는 받을 수 있어요. 아직 보정에는 쓰지 않았어요.": "Temperature, wind speed and precipitation are available. Not yet used for correction.",
 "출처 Sentinel-5P TROPOMI 대류권 NO2(유럽우주국·코페르니쿠스 공식 L2 OFFL) · AWS 공개 저장소의 격자 자료에서 지역 상자 통계만 추출":
   "Source: Sentinel{0}P TROPOMI tropospheric NO{1} (official ESA/Copernicus L{2} OFFL) · only zone-box statistics extracted from gridded data in the AWS public bucket",
 "산업권 위치와 평년 대비 상태": "Industrial zone locations and status vs. normal",
 "부족": "too few", "월별 추세": "monthly trend", "월별 주변 대비 농도": "monthly concentration relative to surroundings",
})
A = open(ROOT + "i18n-en.js", encoding="utf-8").read(); B = open(ROOT + "i18n-en2.js", encoding="utf-8").read()
END = "};if(window.__i18n&&window.__i18n.add)window.__i18n.add(D);else window.__I18N_D2=D;})();"
assert B.count(END) == 1
add, skip = {}, []
for k, v in E.items():
    lit = json.dumps(k, ensure_ascii=False) + ":"
    if lit in A or lit in B:
        skip.append(k)
    else:
        add[k] = v
print("만든 항목", len(E), "· 이미 있어 건너뜀", len(skip), "· 넣을 항목", len(add), "· 건너뛴 예", skip[:14])
if "--write" in sys.argv:
    ins = "," + ",".join(json.dumps(k, ensure_ascii=False) + ":" + json.dumps(v, ensure_ascii=False) for k, v in add.items())
    B2 = B.replace(END, ins + END)
    open(ROOT + "i18n-en2.js", "w", encoding="utf-8").write(B2)
    print("i18n-en2.js", len(B.encode()), "→", len(B2.encode()), "(+%d)" % (len(B2.encode()) - len(B.encode())))
