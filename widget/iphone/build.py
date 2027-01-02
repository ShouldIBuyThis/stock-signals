#!/usr/bin/env python3
"""src.js + 갤럭시 위젯과 같은 읽기 코드(assets/head·read·go.js, brief/core·view.js) → jigeumini.js(본체) · install.js(붙여 넣는 짧은 설치 코드) · 지금이니.scriptable(열면 바로 등록되는 파일)"""
import json, os, re
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(D, '../app/src/main/assets')
V = '1.4.1'
UP = 'https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/claude/bear-market-winrate-analysis-2ysjph/widget/iphone/jigeumini.js'
rd = lambda n: open(os.path.join(A, n), encoding='utf8').read()
s = open(os.path.join(D, 'src.js'), encoding='utf8').read().replace('@@V@@', V).replace('@@UPDATE@@', UP)
for k in ('head', 'read', 'go'):
    x = rd(k + '.js'); assert '</script' not in x.lower(); s = s.replace(f'@@{k.upper()}@@', json.dumps(x, ensure_ascii=False).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029'))
s = s.replace('@@BRIEF@@', '\n'.join(open(os.path.join(D, '../brief', n), encoding='utf8').read() for n in ('core.js', 'view.js')))   # 주간 브리핑의 글과 그림은 갤럭시와 같은 파일
assert '@@' not in s, re.findall(r'.{20}@@.{20}', s)
open(os.path.join(D, 'jigeumini.js'), 'w', encoding='utf8').write(s)
json.dump({'always_run_in_app': False, 'icon': {'color': 'blue', 'glyph': 'chart-line'}, 'name': '지금이니', 'script': s.split('\n', 3)[3], 'share_sheet_inputs': []}, open(os.path.join(D, '지금이니.scriptable'), 'w', encoding='utf8'), ensure_ascii=False)
open(os.path.join(D, 'install.js'), 'w', encoding='utf8').write('const r = new Request("' + UP + '"), s = await r.loadString();\nconst ok = r.response.statusCode === 200 && s.startsWith("// Variables used by Scriptable."), f = /Mobile Documents/.test(module.filename) ? FileManager.iCloud() : FileManager.local();\nif (ok) f.writeString(f.joinPath(f.documentsDirectory(), "지금이니.js"), s);\nconst a = new Alert(); a.title = ok ? "설치했어요" : "받지 못했어요"; a.message = ok ? "목록으로 나가면 \'지금이니\'가 있어요. 한 번 눌러 주세요." : "인터넷 연결을 확인하고 다시 눌러 주세요."; a.addAction("확인"); await a.present();\n')
print(V, len(s.encode()))
