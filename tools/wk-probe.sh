#!/usr/bin/env bash
# 사파리 엔진(WebKit)에서만 나는 화면 문제를 전체 점검 없이 빨리 보는 용도(lab-quick.yml의 cmd로 부른다 · 저장소는 바꾸지 않는다)
# 사용: bash tools/wk-probe.sh "test-peak-ui.js one" "test-main-ui.js steps"
set -u
grep -rl "packages.microsoft.com" /etc/apt/sources.list.d/ 2>/dev/null | xargs -r sudo rm -f
mkdir -p /tmp/wk && (cd /tmp/wk && npm init -y >/dev/null && npm install --silent playwright@1.48.2 && npx playwright install --with-deps webkit >/tmp/wk/inst.log 2>&1) || { tail -5 /tmp/wk/inst.log; exit 1; }
export NODE_PATH=/tmp/wk/node_modules BROWSER=webkit
i=0; pids=()
for a in "$@"; do i=$((i+1)); (node tools/$a >"/tmp/wk/$i.txt" 2>&1; echo "끝 $?" >>"/tmp/wk/$i.txt") & pids+=($!); done
wait "${pids[@]}"; bad=0
for f in /tmp/wk/[0-9]*.txt; do echo "=== $f"; cut -c1-1800 "$f"; grep -q "^끝 0" "$f" || bad=1; done
exit $bad
