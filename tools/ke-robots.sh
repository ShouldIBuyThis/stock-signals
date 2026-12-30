#!/bin/bash
# 국장 실적 일정 공식 출처의 자동 접근 규칙(robots.txt)만 확인한다 — 본문은 받지 않는다
for h in kind.krx.co.kr dart.fss.or.kr opendart.fss.or.kr data.krx.co.kr openapi.krx.co.kr global.krx.co.kr englishdart.fss.or.kr; do
  c=$(curl -s -m 20 -L -o /tmp/r.txt -w '%{http_code} %{content_type}' "https://$h/robots.txt"); echo "@@ $h $c"; head -c 900 /tmp/r.txt | tr -d '\r' | grep -iv '^$' | grep -ai 'agent\|allow\|crawl\|sitemap' | head -20 | sed 's/^/@   /'
done
