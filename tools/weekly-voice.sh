#!/usr/bin/env bash
# 주간 브리핑 해설 한 편 만들기 — 근거 찾기 → 문장 만들기 → 검사. 검사를 통과한 것만 backtest/weekly/wv-<날짜>.json으로 남긴다.
#   bash tools/weekly-voice.sh wr-2027-01-09 <기사 제목 폴더>      (저장소 루트에서 · 이미 있는 해설은 건드리지 않는다)
# 발행본(wr-)·보충 자료(wx-)·순위·점수는 읽기만 한다. 실패하면 0이 아닌 값으로 끝나고 아무것도 남기지 않는다.
set -euo pipefail
ID="$1"; GAL="$2"; W=backtest/weekly; D="${ID#wr-}"; V="$W/wv-$D.json"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
[ ! -e "$V" ] || { echo "$V 이미 있음"; exit 0; }
[ -s "$W/$ID.json" ] && [ -s "$W/wx-$D.json" ] || { echo "발행본이나 보충 자료가 없어 해설을 만들지 않음"; exit 1; }
[ -d "$GAL" ] || { echo "기사 제목 목록이 없어 해설을 만들지 않음"; exit 1; }
timeout 10m python3 tools/an-news.py --gal "$GAL" --issue "$W/$ID.json" --extra "$W/wx-$D.json" --out "$T/ev.json"
timeout 2m python3 tools/an-voice.py --issue "$W/$ID.json" --extra "$W/wx-$D.json" --news "$T/ev.json" --out "$T/wv.json"
timeout 2m python3 tools/test-an-voice.py "$W/$ID.json" "$W/wx-$D.json" "$T/ev.json" "$T/wv.json"
cp "$T/wv.json" "$V"; echo "$V 저장 $(wc -c < "$V")바이트"
