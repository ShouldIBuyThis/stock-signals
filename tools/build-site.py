#!/usr/bin/env python3
"""Pages 배포 폴더(_site)를 화면이 실제로 읽는 파일만으로 만든다 (2026-12-16 용량 2단계 · 원호스트 허락).

왜
  예전 배포는 저장소 전체(path: '.')를 올렸다 — 원장 history/(8MB+), 연구 중간 자료(backtest/peak-volume.json 7MB 등),
  tools/·docs/까지 사이트에 실렸다. 화면은 그중 index.html·econ.js·opex.js·gloss.js·terms.html·signals.json과
  backtest/의 표시용 JSON 28종만 읽는다. 원장·연구 자료는 저장소에 그대로 남고(삭제 아님), 배포만 뺀다.

방법 (목록을 손으로 관리하지 않는다)
  1) 화면 파일(PAGES)을 복사한다.
  2) 화면 코드(index.html·econ.js·opex.js)에 문자열로 적힌 *.json 이름을 모두 찾아,
     그 경로 그대로 또는 backtest/<이름>에서 찾아 같은 상대 경로로 복사한다.
  3) 화면이 부르는데 저장소에 없는 파일이 있으면 실패한다(깨진 화면을 내보내지 않는다).
     단 자동 생성 전이라 아직 없을 수 있는 파일은 OPTIONAL에 적고 경고만 한다.

사용  python3 tools/build-site.py [--out _site] [--check]   (--check: 복사 없이 점검만)
"""
import argparse, glob, os, re, shutil, sys

PAGES = ["index.html", "econ.js", "opex.js", "gloss.js", "capture.js", "newsbanner.js", "nb-detail.js", "themeflow.js", "theme-env.js", "hint-ui.js", "weekly.js", "weekly-brief.js", "weekly-more.js", "weekly-voice.js", "weekly-audit.js", "expert-view.js", "help-ui.js", "sig-pyramid.js", "tension-ui.js", "main-ui.js", "full-ui.js", "paper-ui.js", "cart-ui.js", "peak-ui.js", "hold-ui.js", "universe-ui.js", "hit-ui.js", "brief-ui.js", "ai-data.js", "ai-ui.js", "head-ui.js", "hv-list.js", "hv-player.js", "hv-s01.js", "hv-s01.mp3", "hv-s02.js", "hv-s02.mp3", "hv-s03.js", "hv-s03.mp3", "hv-s04.js", "hv-s04.mp3", "hv-s05.js", "hv-s05.mp3", "hv-s06.js", "hv-s06.mp3", "hv-s07.js", "hv-s07.mp3", "i18n.js", "i18n-en.js", "i18n-en2.js", "terms.html", "signals.json", ".nojekyll", "robot-ui.js", "lab-ui.js", "robot-log.js", "robot-guide.js", "robot-cross.js", "alloc-ui.js", "robot-ui.css", "robot-img/ai.webp", "robot-img/ai_d.webp", "robot-img/bulz.webp", "robot-img/bulz_d.webp", "robot-img/card.webp", "robot-img/card_d.webp", "robot-img/flow.webp", "robot-img/flow_d.webp", "robot-img/gold.webp", "robot-img/gold_d.webp", "robot-img/qqq.webp", "robot-img/qqq_d.webp", "robot-img/row.webp", "robot-img/row_d.webp", "robot-img/sum.webp", "robot-img/sum_d.webp"]
CODE = ["index.html", "econ.js", "opex.js", "gloss.js", "capture.js", "newsbanner.js", "nb-detail.js", "themeflow.js", "theme-env.js", "hint-ui.js", "weekly.js", "weekly-brief.js", "weekly-more.js", "weekly-voice.js", "weekly-audit.js", "expert-view.js", "help-ui.js", "sig-pyramid.js", "tension-ui.js", "main-ui.js", "full-ui.js", "paper-ui.js", "cart-ui.js", "peak-ui.js", "hold-ui.js", "universe-ui.js", "hit-ui.js", "brief-ui.js", "ai-data.js", "ai-ui.js", "robot-ui.js", "lab-ui.js"]
OPTIONAL = {"capacity.json", "backtest/robot-trial.json"}   # 배포 때 tools/capacity.py가 _site 안에 만든다(저장소에는 없음). robot-trial.json은 2027-01-04 미국장 기록부터 생긴다(없으면 화면이 '시작 전'으로 보여 준다). 그 밖의 자료는 전부 있어야 한다
JSON_RE = re.compile(r"""["'`]((?:\./)?[A-Za-z0-9_\-/]+\.json)["'`?]""")


def referenced_json(root):
    names = set()
    for f in CODE:
        p = os.path.join(root, f)
        if os.path.exists(p):
            names.update(m.lstrip("./") for m in JSON_RE.findall(open(p, encoding="utf-8").read()))
    return sorted(names)


def resolve(root, name):
    for cand in (name, os.path.join("backtest", name), os.path.join("backtest", "weekly", name)):   # 주간 리포트(weekly.js)는 backtest/weekly/ 안의 파일을 이름만으로 부른다
        if os.path.isfile(os.path.join(root, cand)):
            return cand
    return None


def plan(root):
    files, missing = [], []
    for f in PAGES:
        if os.path.isfile(os.path.join(root, f)):
            files.append(f)
        elif f != ".nojekyll":
            missing.append(f)
    for n in referenced_json(root):
        if n in PAGES:
            continue
        r = resolve(root, n)
        if r:
            if r not in files:
                files.append(r)
        elif n not in OPTIONAL:
            missing.append(n)
    # 발행된 주간 리포트 원본 — 화면이 목록(index.json)을 보고 부르므로 이름이 코드에 없다
    files += sorted(os.path.relpath(f, root).replace(os.sep, "/") for f in glob.glob(os.path.join(root, "backtest", "weekly", "w[rvx]-*.json")) + glob.glob(os.path.join(root, "backtest", "weekly", "ra-*.json")))
    return files, missing


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--out", default="_site")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    files, missing = plan(a.root)
    size = sum(os.path.getsize(os.path.join(a.root, f)) for f in files)
    print(f"배포 파일 {len(files)}개 · {size / 1048576:.2f} MB (화면 {sum(1 for f in files if '/' not in f)} · 자료 {sum(1 for f in files if '/' in f)})")
    if missing:
        print("::error::화면이 부르는데 저장소에 없는 파일: " + ", ".join(missing))
        sys.exit(1)
    if a.check:
        return
    out = a.out
    if os.path.exists(out):
        shutil.rmtree(out)
    for f in files:
        dst = os.path.join(out, f)
        os.makedirs(os.path.dirname(dst) or out, exist_ok=True)
        shutil.copy2(os.path.join(a.root, f), dst)
    if not os.path.exists(os.path.join(out, ".nojekyll")):
        open(os.path.join(out, ".nojekyll"), "w").close()
    print(f"→ {out}/ 작성")


if __name__ == "__main__":
    main()
