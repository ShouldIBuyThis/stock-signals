# 사본의 시험에만 '무엇이 달라졌는지'를 찍는 줄을 더한다(저장소 시험은 그대로)
import sys
f=sys.argv[1]; s=open(f).read()
a="ok(tag + ' 필터·검색어·저장값·주소 그대로', before === (await p.snap()));"
assert s.count(a)==1
b="""{ const s2 = await p.snap(), X = JSON.parse(before), Y = JSON.parse(s2), D = []; for (const k of new Set([...Object.keys(X[0]), ...Object.keys(Y[0])])) if (X[0][k] !== Y[0][k]) D.push('state.' + k + ' ' + String(X[0][k]).slice(0, 80) + ' → ' + String(Y[0][k]).slice(0, 80)); X[1].filter(k => !Y[1].includes(k)).forEach(k => D.push('-' + k.slice(0, 120))); Y[1].filter(k => !X[1].includes(k)).forEach(k => D.push('+' + k.slice(0, 120))); if (X[2] !== Y[2]) D.push('검색어'); if (X[3] !== Y[3]) D.push('주소 ' + X[3] + ' → ' + Y[3]); ok(tag + ' 필터·검색어·저장값·주소 그대로', before === s2, D.join(' | ')); }"""
open(f,'w').write(s.replace(a,b))
