#!/usr/bin/env bash
# 여러 브라우저·여러 버전에서 종합 순위를 뽑아 비교한다(읽기 전용 · 저장소 밖에 설치)
set -u; O=/tmp/rkout; mkdir -p "$O"
one(){ v=$1; shift; d=/tmp/pw-$v; mkdir -p "$d"; (cd "$d" && npm init -y >/dev/null && npm i --silent --no-audit --no-fund "playwright@$v" >/dev/null 2>&1 && PLAYWRIGHT_BROWSERS_PATH="$d/b" npx playwright install --with-deps "$@" >"$d/i.txt" 2>&1 || tail -3 "$d/i.txt")
  for b in "$@"; do PLAYWRIGHT_BROWSERS_PATH="$d/b" NODE_PATH="$d/node_modules" BROWSER=$b timeout 200 node tools/rank-browsers.js "$O/$v-$b.json" || echo "실패 $v $b"; done; }
for a in "1.56.1 chromium webkit firefox" "1.49.1 chromium webkit firefox" "1.45.3 chromium"; do one $a; done
node tools/rank-browsers.js --compare "$O"
