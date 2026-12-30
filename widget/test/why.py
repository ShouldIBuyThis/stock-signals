#!/usr/bin/env python3
"""안드로이드 17 가상 기기의 시스템이 접은 화면에서 다시 시작되는 까닭 가리기 (읽기 전용 진단)
  같은 동작을 우리 앱을 설치하기 전 → 설치한 뒤 순서로 시키고, 구간마다 시스템이 몇 번 다시 시작됐는지 센다.
  python3 why.py <저장소> <시험판.apk> <결과 폴더>"""
import os, re, subprocess, sys, time
ROOT, APK, OUT = sys.argv[1:4]
PK = 'kr.jigeumini.widget.check'


def adb(*a, t=60):
    try:
        r = subprocess.run(['adb', *a], capture_output=True, timeout=t)
    except subprocess.TimeoutExpired:
        return ''
    return (r.stdout + r.stderr).decode('utf8', 'replace')


sh = lambda c, t=60: adb('shell', c, t=t)
pid = lambda: re.sub(r'\D', '', sh('pidof system_server'))
seen, res = set(), []


def steady(t=200):
    e, last, n = time.time() + t, '', 0
    while time.time() < e:
        p = pid()
        n = n + 1 if p and p == last and sh('getprop sys.boot_completed').strip() == '1' and 'mCurrentFocus=Window' in sh('dumpsys window displays') else 0
        last = p
        if n >= 3:
            sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
            time.sleep(2)
            return
        time.sleep(3)
    print('STEADY 시간 초과', flush=True)


def why():
    """새로 생긴 시스템 오류 기록을 한 번씩만 찍는다"""
    for tag in ('system_server_native_crash', 'system_server_crash', 'system_server_watchdog', 'SYSTEM_TOMBSTONE', 'system_app_native_crash', 'data_app_native_crash'):
        for b in re.split(r'(?m)^={20,}$', sh('dumpsys dropbox --print ' + tag))[1:]:
            k = b.strip().split('\n')[0]
            if k in seen:
                continue
            seen.add(k)
            L = [x.rstrip() for x in b.split('\n') if x.strip()]
            key = [x for x in L if re.search(r'Cmdline|^pid:|signal |Abort message|Subject|Exception|Cause', x)][:8]
            fr = [x.strip() for x in L if re.search(r'^\s+#\d\d pc|^\s+at ', x)][:22]
            print('REC', k[:120]); [print('   ', x[:220]) for x in key + fr]
    print('INIT', sh("logcat -d -b all | grep -E 'Fatal signal|init *: .*(received signal|exited with|Sending signal)|Zygote.*(exit|signal)|SurfaceFlinger.*(abort|FATAL)|Watchdog' | tail -14 | cut -c1-230").strip(), flush=True)


def phase(name, f, n):
    bad = 0
    for i in range(n):
        a = pid()
        sh('logcat -c')
        f(i)
        time.sleep(3)
        sh('uiautomator dump /sdcard/u.xml', 40)
        if pid() != a:
            bad += 1
            time.sleep(8)
            print(f'RESTART {name} {i + 1}번째', a, '→', pid(), flush=True)
            why()
            steady()
    res.append((name, bad, n))
    print('PHASE', name, f'다시 시작 {bad}/{n}', flush=True)


def fold(on, size=True):
    st = sh('cmd device_state print-states')
    m = {b.lower(): a for a, b in re.findall(r"identifier=(\d+), name='([^']+)'", st)}
    k = next((v for q, v in m.items() if ('closed' in q or q == 'folded') == on and (on or q in ('opened', 'open', 'unfolded'))), '0' if on else '2')
    sh('cmd device_state state ' + k)
    sh('wm size 1080x2520' if on and size else 'wm size reset')
    time.sleep(6)
    sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
    print('SCREEN', 'fold' if on else 'open', re.findall(r'cur=(\d+x\d+)', sh('dumpsys window displays'))[:1], flush=True)


srv = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.py'), ROOT, OUT + '/over', OUT + '/server.log'])
print(adb('root').strip()); time.sleep(4); adb('wait-for-device')
print('DEVICE', sh('getprop ro.build.version.release').strip(), sh('getprop ro.build.fingerprint').strip())
sh('settings put global hide_error_dialogs 1')
apps = ['-a android.settings.SETTINGS', '-a android.intent.action.VIEW -d content://com.android.contacts/contacts', '-a android.settings.WIFI_SETTINGS']
other = lambda i: sh('am start -W ' + apps[i % 3]) and time.sleep(3) or sh('input keyevent KEYCODE_HOME')
site = lambda i: sh(f"am start -W -n {PK}/kr.jigeumini.widget.SiteActivity -d 'jg://go/{('signals', 'brief', 'robot')[i % 3]}?t='") and time.sleep(14) or sh('input keyevent KEYCODE_HOME')
host = lambda i: sh(f'am start -W -n {PK}/kr.jigeumini.widget.HostActivity --es set "8,350,400,0;4,350,185,0;2,165,185,0"') and time.sleep(8) or sh('input keyevent KEYCODE_HOME')
print('우리 앱 설치됨?', bool(sh('pm list packages ' + PK).strip()))
phase('A 앱 없음·펼침', other, 4)
fold(True)
phase('B 앱 없음·접힘', other, 8)
fold(False)
print(adb('install', '-r', '-g', APK, t=180).strip())
sh(f'pm grant {PK} android.permission.ACCESS_LOCAL_NETWORK'); sh(f'appwidget grantbind --package {PK} --user 0')
phase('C 위젯·펼침', host, 4)
phase('D 사이트 화면·펼침', site, 4)
fold(True)
phase('E 위젯·접힘', host, 4)
phase('F 사이트 화면·접힘', site, 5)
fold(True, False)
phase('G 사이트 화면·접힘 신호만(크기 그대로)', site, 3)
print('\nRESULT', ' | '.join(f'{a} {b}/{c}' for a, b, c in res), flush=True)
srv.kill()
