#!/usr/bin/env python3
"""도움말 STEP 영상의 내레이션을 한 번만 녹음한다(제미나이 무료 한도 · CI 전용).

  · 영상을 볼 때는 AI를 부르지 않는다 — 여기서 만든 소리 파일만 재생한다.
  · 무료 한도를 넘거나 무료로 못 쓰면 그대로 멈춘다(유료 전환·우회 없음).
  · 결과는 로그에 base64로 남긴다(@@A 번호 조각). 받아서 자르고 줄이는 일은 사람이 확인하며 한다.
환경변수 GEMINI_API_KEY는 값을 찍지 않는다.
사용법: python3 tools/hv-voice.py <대본.json> <목소리,목소리…>   대본 = {"lines": ["문장", …]}
"""
import base64, json, os, re, subprocess, sys, time, urllib.error, urllib.request

API = "https://generativelanguage.googleapis.com/v1beta/"
KEY = os.environ.get("GEMINI_API_KEY", "").strip()


def call(path, body=None):
    q = urllib.request.Request(API + path, data=json.dumps(body).encode() if body else None,
                               headers={"x-goog-api-key": KEY, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(q, timeout=120) as r:
            return json.load(r), None
    except urllib.error.HTTPError as e:
        t = e.read().decode("utf-8", "replace")
        m = re.search(r'"message":\s*"([^"]{0,300})', t)
        lim = re.findall(r'"quota(?:Id|Value)":\s*"([^"]+)"', t)
        return None, f"{e.code} {m.group(1) if m else ''} {lim}".replace(KEY, "***")


def say(models, voice, lines):
    text = ("다음 문장들을 한국 증권 앱의 안내 영상 성우처럼 읽어 주세요. 따뜻하고 또렷한 여성 목소리, 자연스러운 서울말, "
            "조금 경쾌한 속도로 읽고, 과장하지 않아요. 문장과 문장 사이는 1.5초쯤 완전히 쉬어요. 문장만 읽어요.\n\n" + "\n\n".join(lines))
    for m in models:
        d, e = call(f"models/{m}:generateContent", {"contents": [{"parts": [{"text": text}]}], "generationConfig": {
            "responseModalities": ["AUDIO"], "speechConfig": {"languageCode": "ko-KR", "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}})
        if e:
            print(f"- {voice} · {m}: 실패 {e}"); time.sleep(3); continue
        p = next((x["inlineData"] for x in d["candidates"][0].get("content", {}).get("parts", []) if "inlineData" in x), None)
        if p:
            return m, p["mimeType"], base64.b64decode(p["data"])
        print(f"- {voice} · {m}: 소리 없음", d["candidates"][0].get("finishReason"))
    return None


def main():
    lines = json.load(open(sys.argv[1], encoding="utf-8"))["lines"]
    d, e = call("models?pageSize=200")
    if e:
        sys.exit("모델 목록 실패 " + e)
    models = [m["name"].split("/")[1] for m in d["models"] if "tts" in m["name"]]
    print("소리 모델:", models)
    models.sort(key=lambda m: ("flash" not in m, m), reverse=False)
    flash = sorted([m for m in models if "flash" in m], reverse=True)
    import imageio_ffmpeg
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    for v in sys.argv[2].split(","):
        r = say(flash, v, lines)
        if not r:
            continue
        m, mime, raw = r
        rate = int((re.search(r"rate=(\d+)", mime) or [0, "24000"])[1])
        fl = subprocess.run([ff, "-loglevel", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "-", "-f", "flac", "-compression_level", "12", "-"], input=raw, capture_output=True, check=True).stdout
        print(f"+ {v} · {m} · {rate}Hz · {len(raw) / 2 / rate:.1f}초 · flac {len(fl)}B")
        # 다시 받아 적게 해서 대본대로 읽었는지 본다(무료 글 모델)
        t, e = call("models/gemini-3.5-flash-lite:generateContent", {"contents": [{"parts": [
            {"inlineData": {"mimeType": "audio/flac", "data": base64.b64encode(fl).decode()}},
            {"text": "이 한국어 녹음을 들리는 그대로 받아 적고, 마지막 줄에 목소리 성별·발음 정확도(1~5)·자연스러움(1~5)·어색한 곳을 한 줄로 적어 주세요."}]}]})
        print("  받아쓰기:", e or t["candidates"][0]["content"]["parts"][0]["text"].replace("\n", " / "))
        b = base64.b64encode(fl).decode()
        for i in range(0, len(b), 6000):
            print(f"@@A {v} {i // 6000} {b[i:i + 6000]}")
        time.sleep(8)


if __name__ == "__main__":
    main()
