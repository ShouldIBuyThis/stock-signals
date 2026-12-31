const r = new Request("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/claude/bear-market-winrate-analysis-2ysjph/widget/iphone/jigeumini.js"), s = await r.loadString();
const ok = r.response.statusCode === 200 && s.startsWith("// Variables used by Scriptable."), f = /Mobile Documents/.test(module.filename) ? FileManager.iCloud() : FileManager.local();
if (ok) f.writeString(f.joinPath(f.documentsDirectory(), "지금이니.js"), s);
const a = new Alert(); a.title = ok ? "설치했어요" : "받지 못했어요"; a.message = ok ? "목록으로 나가면 '지금이니'가 있어요. 한 번 눌러 주세요." : "인터넷 연결을 확인하고 다시 눌러 주세요."; a.addAction("확인"); await a.present();
