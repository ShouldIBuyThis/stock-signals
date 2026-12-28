"""ETF 로봇 셋의 오늘 상태(읽기 전용): 12-24는 성탄절 휴장으로 그 주 마지막 거래일이라, 그날 종가로 스위치 판단을 확인한다."""
import importlib.util, os, sys, numpy as np
sp = importlib.util.spec_from_file_location("es", os.path.join(os.path.dirname(os.path.abspath(__file__)), "es-switch.py")); E = importlib.util.module_from_spec(sp); sys.modules["es"] = E; sp.loader.exec_module(E)
D = E.load(sys.argv[1], sys.argv[2]); F = D["X"]; d = D["P"].d; g = lambda t: F.C[:, F.ix[t]] / np.r_[np.full(20, np.nan), F.C[:-20, F.ix[t]]] - 1
a, b = [np.mean([g(t) for t in z], 0) for z in (("XLK", "SMH"), ("XLF", "XLP", "XLU", "XLV"))]; print("주 마지막 날 목록 끝", d[D["wk"][-3:]])
for i in (-6, -5, -4, -3, -2, -1): print("@now", int(d[i]), round(float(a[i]), 4), round(float(b[i]), 4), "QLD 쪽" if a[i] > b[i] else "SCHD 쪽", {t: round(float(g(t)[i]), 4) for t in ("XLK", "SMH", "XLF", "XLP", "XLU", "XLV")})
