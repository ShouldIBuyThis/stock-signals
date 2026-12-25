#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""경제점수 타당성 연구 — 공식 무료 자료를 받을 수 있는지만 확인한다(읽기 전용, 파일을 쓰지 않는다).
미국 인구조사국 경제지표 묶음(CSV 압축): 서비스업 분기 매출(QSS) · 제조업 출하·수주(M3) · 소매(MRTS) · 건설(VIP).
robots.txt가 막으면 받지 않는다. 거절(401·403)은 우회하지 않는다."""
import io, os, re, sys, time, urllib.parse, urllib.robotparser, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import econ_sources as ES

BASE = "https://www.census.gov/econ/currentdata/datasets/"


def sections(txt):
    """묶음 CSV는 'CATEGORIES' 'DATA TYPES' … 'DATA' 제목 줄로 나뉜 한 파일이다."""
    out, cur = {}, None
    for ln in txt.splitlines():
        s = ln.strip().strip('"').rstrip(",")
        if s in ("CATEGORIES", "DATA TYPES", "ERROR TYPES", "GEO LEVELS", "TIME PERIODS", "NOTES", "DATA", "DATA UPDATED ON"):
            cur = s
            out[cur] = []
        elif cur and s:
            out[cur].append(ln)
    return out


def main():
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.parse(ES.http("https://www.census.gov/robots.txt", timeout=30).decode("utf-8", "replace").splitlines())
        print("robots", {f: rp.can_fetch(ES.UA["User-Agent"], BASE + f) for f in ("QSS-mf.zip", "M3-mf.zip")}, flush=True)
    except Exception as e:
        print("robots 확인 실패 — 멈춤", type(e).__name__, str(e)[:80])
        return
    links = {}
    for page in ("https://www.census.gov/econ/currentdata/datasets/", "https://www.census.gov/econ/currentdata/datasets/index",
                 "https://www.census.gov/econ/currentdata/"):          # 공식 목록 페이지에 적힌 링크만 쓴다
        try:
            h = ES.http(page, timeout=60, tries=2).decode("utf-8", "replace")
            L = re.findall(r'(?:href|value|data-[a-z]+)="([^"]*(?:zip|programCode)[^"]*)"', h, re.I)
            print("목록", page, len(h), len(L), L[:30], flush=True)
            for x in L:
                m = re.search(r"(?:programCode=|/)([A-Z0-9]{2,9})(?:-mf\.zip|\b)", x)
                if m:
                    links.setdefault(m.group(1), urllib.parse.urljoin(page, x))
        except Exception as e:
            print("목록 실패", page, type(e).__name__, str(e)[:80], flush=True)
    for f in ("QSS", "M3", "VIP"):
        if f not in links or not rp.can_fetch(ES.UA["User-Agent"], links[f]):
            print(f, "목록에 없거나 robots 금지", links.get(f))
            continue
        t0 = time.time()
        try:
            b = ES.http(links[f], timeout=90, tries=2)
            z = zipfile.ZipFile(io.BytesIO(b))
            n = max(z.namelist(), key=lambda x: z.getinfo(x).file_size)
            s = sections(z.read(n).decode("latin-1"))
            print(f"== {f} {len(b) // 1024}KB {n} {time.time() - t0:.1f}s", {k: len(v) for k, v in s.items()}, flush=True)
            for k in ("CATEGORIES", "DATA TYPES"):
                for ln in s.get(k, [])[:(140 if f[0] == "Q" else 90)]:
                    print("  ", k[:3], ln[:110])
            print("   TIME", s.get("TIME PERIODS", [])[:2], s.get("TIME PERIODS", [])[-1:], "DATA", s.get("DATA", [])[:3], s.get("DATA", [])[-1:])
        except Exception as e:
            print(f"== {f} 실패 {type(e).__name__} {str(e)[:120]}", flush=True)
        time.sleep(2)


if __name__ == "__main__":
    main()
