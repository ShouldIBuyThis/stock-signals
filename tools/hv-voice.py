#!/usr/bin/env python3
"""도움말 STEP 영상의 내레이션을 한 번만 녹음한다(제미나이 무료 한도 · CI 전용).

  · 영상을 볼 때는 AI를 부르지 않는다 — 여기서 만든 소리 파일만 재생한다.
  · 무료 한도를 넘거나 무료로 못 쓰면 그대로 멈춘다(유료 전환·우회 없음).
  · 결과는 로그에 base64로 남긴다(@@A 번호 조각). 문장을 장면 시작 시각에 맞춰 놓은 mp3 하나다. 장면 파일(steps의 d)과 대본의 at이 같아야 한다.
환경변수 GEMINI_API_KEY는 값을 찍지 않는다.
사용법: python3 tools/hv-voice.py <대본.json> <목소리,목소리…>   대본 = {"lines": ["문장", …], "at": [장면 시작 ms, …], "total": 전체 ms}
"""
import base64, json, os, re, subprocess, sys, time, urllib.error, urllib.request

import numpy as np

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
    # 연출 지시는 영어로 따로 적는다 — 한국어로 붙여 쓰면 지시문까지 소리 내어 읽는다(12-26 첫 녹음에서 확인).
    text = ("Synthesize speech for the TRANSCRIPT only. Never read these notes aloud.\n### NOTES\nVoice: a warm, friendly Korean woman narrating a short app tutorial, standard Seoul accent. "
            "Pace: calm and unhurried, about five syllables per second. Leave a full two-second silence between lines.\n### TRANSCRIPT\n" + "\n\n".join(lines))
    for m in models:
        d, e = call(f"models/{m}:generateContent", {"contents": [{"parts": [{"text": text}]}], "generationConfig": {
            "responseModalities": ["AUDIO"], "speechConfig": {"languageCode": "ko-KR", "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}})
        if e:
            print(f"- {voice} · {m}: 실패 {e}"); time.sleep(3); continue
        p = next((x["inlineData"] for x in d["candidates"][0].get("content", {}).get("parts", []) if "inlineData" in x), None)
        if p:
            return m, int((re.search(r"rate=(\d+)", p["mimeType"]) or [0, "24000"])[1]), base64.b64decode(p["data"])
        print(f"- {voice} · {m}: 소리 없음", d["candidates"][0].get("finishReason"))
    return None


def cut(x, sr, gap=.8):
    """조용한 곳(0.8초 이상)에서 문장을 나눈다 → [(시작, 끝)] 초"""
    w = int(sr * .02); n = len(x) // w; e = np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1)); on = np.nonzero(e > max(.006, np.percentile(e, 95) * .04))[0]
    out, s, last = [], on[0], on[0]
    for i in on[1:]:
        if (i - last) * .02 > gap: out.append((s, last + 1)); s = i
        last = i
    out.append((s, last + 1)); return [(max(0, a * .02 - .04), b * .02 + .08) for a, b in out if (b - a) * .02 > .3]


def lay(ff, x, sr, segs, at, total, lead=.3, tail=.25):
    """문장을 장면 시작 시각에 맞춰 놓는다. 장면보다 길면 최대 12%까지만 빠르게(높이는 그대로) — 그래도 길면 멈춘다."""
    y = np.zeros(int(total / 1000 * sr)); ends = at[1:] + [total]; info = []
    for (a, b), s, e in zip(segs, at, ends):
        z, room = x[int(a * sr):int(b * sr)], (e - s) / 1000 - lead - tail; k = max(1, len(z) / sr / room)
        if k > 1.12: return None, f"{len(z) / sr:.2f}초 > {room:.2f}초"
        if k > 1: z = np.frombuffer(subprocess.run([ff, "-loglevel", "error", "-f", "f64le", "-ar", str(sr), "-ac", "1", "-i", "-", "-af", f"atempo={k:.3f}", "-f", "f64le", "-"], input=z.tobytes(), capture_output=True, check=True).stdout)
        z = z * min(.13 / np.sqrt((z ** 2).mean()), .89 / np.abs(z).max()); f = int(sr * .012); r = np.linspace(0, 1, f); z[:f] *= r; z[-f:] *= r[::-1]
        i = int((s / 1000 + lead) * sr); y[i:i + len(z)] += z[:len(y) - i]; info.append(f"{len(z) / sr:.2f}" + (f"(x{k:.2f})" if k > 1 else ""))
    return y, info


def main():
    lines = json.load(open(sys.argv[1], encoding="utf-8"))["lines"]
    d, e = call("models?pageSize=200")
    if e:
        sys.exit("모델 목록 실패 " + e)
    models = [m["name"].split("/")[1] for m in d["models"] if "tts" in m["name"]]
    print("소리 모델:", models)
    flash = sorted([m for m in models if "flash" in m], reverse=True)
    import imageio_ffmpeg
    ff, J = imageio_ffmpeg.get_ffmpeg_exe(), json.load(open(sys.argv[1], encoding="utf-8"))
    for v in sys.argv[2].split(","):
        r = say(flash, v, lines); time.sleep(5)
        if not r:
            continue
        m, sr, raw = r; x = np.frombuffer(raw, np.int16).astype(float) / 32768; g = cut(x, sr)
        print(f"+ {v} · {m} · {sr}Hz · {len(x) / sr:.1f}초 · 나뉜 문장 {len(g)}개", [round(b - a, 2) for a, b in g])
        if len(g) != len(lines): print("  문장 수가 대본과 달라 쓰지 않는다"); continue
        y, info = lay(ff, x, sr, g, J["at"], J["total"])
        if y is None: print("  장면보다 길다:", info); continue
        mp3 = subprocess.run([ff, "-loglevel", "error", "-f", "f64le", "-ar", str(sr), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "40k", "-map_metadata", "-1", "-f", "mp3", "-"], input=y.tobytes(), capture_output=True, check=True).stdout
        print(f"  문장 길이 {info} · mp3 {len(mp3)}B")
        t, e = call("models/gemini-3.5-flash-lite:generateContent", {"contents": [{"parts": [{"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(mp3).decode()}},
            {"text": "이 녹음에서 들리는 말을 처음부터 끝까지 빠짐없이 [초] 문장 형식으로 받아 적고, 마지막 줄에 목소리 성별 · 잘리거나 어색하게 들리는 곳을 적어 주세요."}]}]})
        print("  받아쓰기:", e or t["candidates"][0]["content"]["parts"][0]["text"].replace("\n", " / "))
        b = base64.b64encode(mp3).decode()
        for i in range(0, len(b), 6000): print(f"@@A {v} {i // 6000} {b[i:i + 6000]}")


if __name__ == "__main__":
    main()
