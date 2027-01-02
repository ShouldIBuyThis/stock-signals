#!/bin/bash
# 빌드 → 접히는 가상 기기 켜기 → drive.py 시험 → 화면과 서명 전 APK를 로그로 내보내기 (lab-quick에서 실행)
#   API=36 bash widget/test/ci.sh [--reboot]   ·   LIVE=1 = 실제 사이트 한 번 확인   ·   SAVER=1 = 절전모드 시험   ·   TAPS=1 = 받는 도중에 또 누르기   ·   FULL=1 = 종합 전체·작은 위젯의 종목 이름   ·   RENEW=1 = 앱 안 업데이트   ·   FOCUS=1|2 = 신호 · 옵션·경제 · 실적 위젯   ·   BRIEF=1 = 주간 브리핑 위젯   ·   ONLY_BUILD=1 = 빌드만
set -u
R=$(pwd); O=/tmp/w; mkdir -p $O; API=${API:-36}; IMG="system-images;android-$API;${KIND:-google_apis};x86_64"; B=$ANDROID_HOME/cmdline-tools/latest/bin
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules > /dev/null
python3 widget/test/ids.py || exit 1
sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
pip install -q pillow
(yes | $B/sdkmanager --install "$IMG" emulator platform-tools > $O/sdk.log 2>&1; echo "image $?") &
(cd widget && gradle --no-daemon -q :app:assembleCheck :app:assembleRelease 2>&1 | grep -v '^$' | tail -40)
wait
if [ "${RENEW:-}" = 1 ]; then
  mkdir -p $O/k; cp widget/app/build/outputs/apk/check/app-check.apk widget/app/build/outputs/apk/release/app-release-unsigned.apk $O/k/
  (cd widget && gradle --no-daemon -q -Pvc=$(( $(grep -oP '\?: "\K\d+' app/build.gradle.kts) + 1 )) :app:assembleCheck 2>&1 | grep -v '^$' | tail -10)
  cp widget/app/build/outputs/apk/check/app-check.apk $O/next.apk; cp $O/k/app-check.apk widget/app/build/outputs/apk/check/
  keytool -genkeypair -keystore $O/f.p12 -storepass testtest -alias t -keyalg RSA -keysize 2048 -validity 30 -dname CN=f 2> /dev/null
  $(ls -d $ANDROID_HOME/build-tools/* | tail -1)/apksigner sign --ks $O/f.p12 --ks-pass pass:testtest --out $O/fake.apk $O/next.apk
fi
if [ "${BRIEF:-}" = 1 ]; then   # 지금 쓰는 판(1.3.1) 위에 덮어쓰기: 그때 코드로 시험판을 따로 만든다
  git fetch -q --depth 1 origin ${OLD:-26daca305d32179cbef58c1888aedc3bd2c88087} 2>/dev/null; S=$(git rev-parse FETCH_HEAD); git worktree add -q $O/was $S && (cd $O/was/widget && gradle --no-daemon -q :app:assembleCheck 2>&1 | grep -v '^$' | tail -10)
  cp $O/was/widget/app/build/outputs/apk/check/app-check.apk $O/old.apk; git worktree remove --force $O/was; ls -l $O/old.apk || exit 1
fi
C=widget/app/build/outputs/apk/check/app-check.apk; A=widget/app/build/outputs/apk/release/app-release-unsigned.apk
ls -l $C $A || exit 1
sha256sum $A; $(ls -d $ANDROID_HOME/build-tools/* | tail -1)/aapt2 dump badging $A | grep -E "package|sdkVersion|targetSdk|uses-permission|launchable"
base64 -w 3000 $A | sed 's/^/@@F app.apk /'
[ "${ONLY_BUILD:-}" = 1 ] && exit 0
export ANDROID_AVD_HOME=$O/avd; mkdir -p $ANDROID_AVD_HOME
echo no | $B/avdmanager create avd -n f -k "$IMG" -d "7.6in Foldable" --force > $O/avd.log 2>&1 || { tail -20 $O/avd.log; ls $ANDROID_HOME/system-images; tr '\r' '\n' < $O/sdk.log | grep -v '\[=' | tail -5; exit 1; }
sed -i '/hw.ramSize/d;/disk.dataPartition.size/d' $ANDROID_AVD_HOME/f.avd/config.ini; printf "hw.ramSize=${RAM:-4096}\n" >> $ANDROID_AVD_HOME/f.avd/config.ini; printf 'disk.dataPartition.size=6G\nhw.keyboard=yes\n' >> $ANDROID_AVD_HOME/f.avd/config.ini
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
nohup emulator -avd f -no-window -gpu swiftshader_indirect -no-snapshot -no-audio -no-boot-anim -camera-back none -camera-front none -timezone Asia/Seoul > $O/emu.log 2>&1 &
timeout 300 adb wait-for-device; for i in $(seq 100); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 3; done
echo "boot $((i * 3))s"
# 켜진 직후 시스템이 한 번 더 시작되는 일이 있어, 필요한 서비스가 연달아 8번 보일 때까지 기다린다
# 안드로이드 17 가상 기기는 화면 아래 손짓 막대를 그리다 멈추는 일이 있어(기기 그림 처리 문제) 단추 세 개 방식으로 바꿔 둔다
nav() { [ "${API%%.*}" -ge 37 ] && adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton 2>/dev/null; true; }
k=0; for i in $(seq 90); do
  [ $k -lt 2 ] && nav > /dev/null
  if [ "$(for x in package window device_state appwidget activity; do adb shell service check $x; done 2>/dev/null | grep -c ': found')" = 5 ] && [ -n "$(adb shell pidof com.android.systemui)" ]; then k=$((k + 1)); else k=0; fi
  [ $k = 8 ] && break; sleep 3
done; echo "ready $((i * 3))s ($k)"; adb shell input keyevent 82
[ $k = 8 ] || adb shell logcat -d -b crash | tail -40
if [ "${LIVE:-}" = 1 ]; then   # 설치용 코드로 실제 사이트를 한 번만 읽는다(시험용 임시 서명)
  keytool -genkeypair -keystore $O/t.p12 -storepass testtest -alias t -keyalg RSA -keysize 2048 -validity 30 -dname CN=t 2> /dev/null
  $(ls -d $ANDROID_HOME/build-tools/* | tail -1)/apksigner sign --ks $O/t.p12 --ks-pass pass:testtest --out $O/live.apk $A
  timeout 500 python3 widget/test/live.py $R $O/live.apk $O 2>&1; E=$?
elif [ "${SAVER:-}" = 1 ]; then   # 절전모드에서 새로고침
  timeout ${LIMIT:-1500} python3 widget/test/saver.py $R $R/$C $O "$@" 2>&1; E=$?
elif [ "${TAPS:-}" = 1 ]; then   # 받는 도중에 또 누르기 · 화면을 끄거나 다른 앱으로 넘어가기
  timeout ${LIMIT:-1500} python3 widget/test/taps.py $R $R/$C $O "$@" 2>&1; E=$?
elif [ "${FULL:-}" = 1 ]; then   # 꽉 찬 위젯과 작은 위젯의 등급별 종목 이름
  timeout ${LIMIT:-1500} python3 widget/test/full.py $R $R/$C $O "$@" 2>&1; E=$?
elif [ -n "${FOCUS:-}" ]; then   # 신호 · 옵션·경제 · 실적 캘린더 위젯 (FOCUS=1 또는 2 — 반씩 나눠 돌린다)
  timeout ${LIMIT:-1500} python3 widget/test/focus.py $R $R/$C $O --part=$FOCUS 2>&1; E=$?
elif [ "${RENEW:-}" = 1 ]; then   # 앱 안 업데이트 단추: 다음 버전 시험판과 서명이 다른 시험판을 따로 만들어 끝까지 눌러 본다
  timeout ${LIMIT:-900} python3 widget/test/renew.py $R $R/$C $O $O/next.apk $O/fake.apk 2>&1; E=$?
elif [ "${BRIEF:-}" = 1 ]; then   # 주간 브리핑 위젯 + 지난 판에서 덮어쓰기
  timeout ${LIMIT:-1500} python3 widget/test/brief.py $R $O/old.apk $O $R/$C 2>&1; E=$?
elif [ "${GALLERY:-}" = 1 ]; then   # 비교 시안용 화면: 대·중·소 × 라이트·다크 × 접은·펼친 화면
  timeout ${LIMIT:-900} python3 widget/test/gallery.py $R $R/$C $O 2>&1; E=$?
elif [ "${WHY:-}" = 1 ]; then   # 시스템이 다시 시작되는 까닭 가리기
  timeout ${LIMIT:-1500} python3 widget/test/why.py $R $R/$C $O 2>&1; E=$?
else
  timeout ${LIMIT:-1500} python3 widget/test/drive.py $R $R/$C $O "$@" 2>&1; E=$?
fi
tail -3 $O/emu.log
for f in $O/*.webp; do base64 -w 3000 $f | sed "s/^/@@F $(basename $f) /"; done
exit $E
