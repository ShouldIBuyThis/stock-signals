#!/usr/bin/env python3
"""저장소·배포 용량 점검 + 300/500/800MB 경고 + 종목 수·기간별 예상 (2026-12-16 용량 2단계 · 원호스트 허락).

측정 (실측만 쓴다 — CLAUDE.md ★ '경고 숫자는 실측만')
  · 저장소: GitHub API repos/{repo}.size(KB, 압축 저장 기준). 없으면 로컬 git count-objects(얕은 복제면 '로컬 추정'으로 표시)
  · 배포: build-site.py가 만든 폴더(_site)의 합계 바이트
  · 첫 화면 전송: index.html + signals.json의 gzip 크기(옵션·경제 탭 파일은 누를 때만 받으므로 제외)
  · 원장 파일 수: 폴더 하나에 900개가 넘으면 알린다(GitHub 웹 목록 1,000개 한계 — 연도 폴더 분할 시점)
경고 단계  저장소·배포 중 큰 쪽이 300MB 이상 '주의', 500MB 이상 '경고', 800MB 이상 '위험'
  → Actions 주석(::warning:: / ::error::)과 작업 요약에 적고, 배포 폴더의 capacity.json으로 화면 꼬리말에 보인다.
  갱신을 멈추지는 않는다(원장 갱신이 끊기는 편이 더 위험) — 단계가 오르면 사람이 정리 계획을 실행한다.

사용
  python3 tools/capacity.py --site _site [--repo-kb N] [--summary $GITHUB_STEP_SUMMARY]
  python3 tools/capacity.py --project            # 300/500/1000종목 × 1/3/5년 예상 표
"""
import argparse, gzip, json, os, re, subprocess
from datetime import datetime, timezone, timedelta

LEVELS = [(800, 3, "위험"), (500, 2, "경고"), (300, 1, "주의")]
DIR_FILE_WARN = 900
# 하루 증가(압축 저장 기준, KB/일) — 2026-11-18~12-16 28일 git 객체를 다시 압축(repack)해 잰 값. 162종목.
#   signals.json 106.1 · history/ 16.3 · backtest 결과 62.3(절반을 종목 비례로 본다) · backtest/*_history 12.8
#   index.html 13.4 · 코드·문서 20.9 · 커밋·트리 11.1 · holdings 0.1  → 합계 243.1 (개발 활동 포함)
GROWTH_TICKER_KB = (106.1 + 16.3 + 62.3 / 2) / 162      # 종목 1개가 하루에 늘리는 양
GROWTH_FIXED_KB = 243.1 - GROWTH_TICKER_KB * 162          # 종목 수와 무관한 양(개발·연구 자료)
GROWTH_FIXED_STEADY_KB = GROWTH_FIXED_KB - 13.4 - 20.9 + 5.0   # 화면·코드 수정이 거의 없을 때(하루 5KB 가정)
KST = timezone(timedelta(hours=9))


def level_of(mb):
    for th, lv, name in LEVELS:
        if mb >= th:
            return lv, name
    return 0, "정상"


def gz_kb(path):
    try:
        return len(gzip.compress(open(path, "rb").read(), 6)) / 1024
    except OSError:
        return None


def repo_kb_api():
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not repo:
        return None
    try:
        out = subprocess.run(["gh", "api", f"repos/{repo}", "--jq", ".size"], capture_output=True, text=True, timeout=30)
        return int(out.stdout.strip()) if out.returncode == 0 and out.stdout.strip().isdigit() else None
    except Exception:
        return None


def repo_kb_local():
    try:
        out = subprocess.run(["git", "count-objects", "-v"], capture_output=True, text=True, timeout=60).stdout
        kv = dict(l.split(": ") for l in out.strip().splitlines() if ": " in l)
        shallow = subprocess.run(["git", "rev-parse", "--is-shallow-repository"], capture_output=True, text=True).stdout.strip() == "true"
        return int(kv.get("size-pack", 0)) + int(kv.get("size", 0)), shallow
    except Exception:
        return None, True


def dir_bytes(d):
    t = n = 0
    for root, _, files in os.walk(d):
        for f in files:
            t += os.path.getsize(os.path.join(root, f)); n += 1
    return t, n


def ledger_counts(root="."):
    out = {}
    for reg in ("us", "kr"):
        p = os.path.join(root, "history", reg)
        if os.path.isdir(p):
            out[f"history/{reg}"] = len(os.listdir(p))
    p = os.path.join(root, "backtest", "option_history")
    if os.path.isdir(p):
        for r, ds, fs in os.walk(p):
            out[os.path.relpath(r, root)] = len(ds) + len(fs)
    return out


def tickers(root="."):
    try:
        d = json.load(open(os.path.join(root, "signals.json"), encoding="utf-8"))
        st = d.get("stocks") or []
        kr = sum(1 for s in st if re.search(r"\.(KS|KQ)$", str(s.get("ticker", ""))))
        return len(st), len(st) - kr, kr
    except Exception:
        return None, None, None


def measure(site, repo_kb_arg):
    rk = repo_kb_arg or repo_kb_api()
    src = ("지정값(GitHub API에서 읽은 값)" if repo_kb_arg else "GitHub API") if rk else None
    if not rk:
        rk, shallow = repo_kb_local()
        src = "로컬 git(얕은 복제 — 실제보다 작을 수 있음)" if shallow else "로컬 git"
    dep_b, dep_n = dir_bytes(site) if site and os.path.isdir(site) else (None, None)
    root = "."
    n, us, kr = tickers(root)
    first = [gz_kb(os.path.join(site or root, f)) for f in ("index.html", "signals.json")]
    first_kb = round(sum(x for x in first if x), 0) if all(first) else None
    repo_mb = round(rk / 1024, 1) if rk else None
    dep_mb = round(dep_b / 1048576, 2) if dep_b is not None else None
    worst = max(x for x in (repo_mb or 0, dep_mb or 0))
    lv, name = level_of(worst)
    lc = ledger_counts(root)
    big_dirs = {k: v for k, v in lc.items() if v >= DIR_FILE_WARN}
    return {
        "generated": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
        "repo_mb": repo_mb, "repo_source": src, "deploy_mb": dep_mb, "deploy_files": dep_n,
        "first_load_gzip_kb": first_kb, "tickers": n, "tickers_us": us, "tickers_kr": kr,
        "level": lv, "level_name": name, "thresholds_mb": [300, 500, 800],
        "dir_files": lc, "dir_file_warn": DIR_FILE_WARN, "dirs_over": big_dirs,
        "growth_kb_per_day_model": {"per_ticker": round(GROWTH_TICKER_KB, 3), "fixed": round(GROWTH_FIXED_KB, 1),
                                    "measured": "2026-11-18~12-16 · 162종목 · 압축 저장 기준 243.1KB/일"},
        "note": "저장소 크기는 GitHub가 보고하는 압축 저장 크기. 배포는 화면이 읽는 파일만(tools/build-site.py). 원장·연구 자료는 저장소에만 있다.",
    }


def project(repo_mb_now, n_now):
    sig_kb = 25.4; sig_gz = 7.87; sig_fixed = 198; sig_gz_fixed = 58       # signals.json 최소화 기준(2026-12-16 실측)
    idx_gz = 343; dep_fixed_mb = 10.58 - 4.86                               # 배포 = 화면·표시 자료(고정) + signals
    rows = []
    for n in (n_now, 300, 500, 1000):
        day = GROWTH_FIXED_KB + GROWTH_TICKER_KB * n
        day_steady = GROWTH_FIXED_STEADY_KB + GROWTH_TICKER_KB * n
        one_time = max(0, n - n_now) * sig_gz / 1024                            # 종목을 늘리는 순간 signals 한 판이 커지는 몫
        r = {"tickers": n, "kb_per_day": round(day), "kb_per_day_steady": round(day_steady),
             "mb_per_year": round(day * 365 / 1024), "repo_mb": {}, "deploy_mb": round(dep_fixed_mb + (sig_fixed + sig_kb * n) / 1024, 1),
             "first_load_gzip_mb": round((idx_gz + sig_gz_fixed + sig_gz * n) / 1024, 2),
             "signals_raw_mb": round((sig_fixed + sig_kb * n) / 1024, 1)}
        for y in (1, 3, 5):
            r["repo_mb"][y] = round(repo_mb_now + one_time + day * 365 * y / 1024)
        r["years_to_300"] = round(max(0, (300 - repo_mb_now - one_time)) / (day * 365 / 1024), 1)
        rows.append(r)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=None)
    ap.add_argument("--repo-kb", type=int, default=None)
    ap.add_argument("--out", default=None, help="capacity.json 경로(기본: --site 안)")
    ap.add_argument("--summary", default=None)
    ap.add_argument("--project", action="store_true")
    a = ap.parse_args()
    m = measure(a.site, a.repo_kb)
    line = (f"저장 용량 — 저장소 {m['repo_mb']}MB({m['repo_source']}) · 배포 {m['deploy_mb']}MB({m['deploy_files']}개) · "
            f"첫 화면 전송 {m['first_load_gzip_kb']}KB · 종목 {m['tickers']}(미 {m['tickers_us']} · 한 {m['tickers_kr']}) · 단계 {m['level_name']}")
    print(line)
    if m["level"] >= 3:
        print(f"::error title=저장 용량 {m['level_name']}::{line} — 800MB 이상. docs/인수인계.md '용량' 절의 정리 계획을 실행해야 합니다.")
    elif m["level"] >= 1:
        print(f"::warning title=저장 용량 {m['level_name']}::{line} — 기준 300·500·800MB")
    for k, v in m["dirs_over"].items():
        print(f"::warning title=폴더 파일 수::{k} {v}개(≥{DIR_FILE_WARN}) — 연도 폴더 분할 시점입니다(GitHub 웹 목록 1,000개 한계).")
    out = a.out or (os.path.join(a.site, "capacity.json") if a.site else None)
    if out:
        json.dump(m, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    if a.summary:
        with open(a.summary, "a", encoding="utf-8") as f:
            f.write(f"### 저장 용량\n{line}\n\n")
    if a.project:
        rows = project(m["repo_mb"] or 0, m["tickers"] or 0)
        print("\n종목 수 | 하루 증가(개발 포함/수정 적을 때) | 1년 증가 | 저장소 1·3·5년 | 300MB까지 | 배포 크기 | 첫 화면 전송(gzip)")
        for r in rows:
            print(f"{r['tickers']:>5} | {r['kb_per_day']}KB / {r['kb_per_day_steady']}KB | {r['mb_per_year']}MB | "
                  f"{r['repo_mb'][1]} · {r['repo_mb'][3]} · {r['repo_mb'][5]}MB | {r['years_to_300']}년 | {r['deploy_mb']}MB | {r['first_load_gzip_mb']}MB")


if __name__ == "__main__":
    main()
