#!/bin/bash
# 빌드 → 접히는 가상 기기 켜기 → drive.py 시험 → 화면과 서명 전 APK를 로그로 내보내기 (lab-quick에서 실행)
#   API=36 bash widget/test/ci.sh [--reboot]
set -u
R=$(pwd); O=/tmp/w; mkdir -p $O; API=${API:-36}; IMG="system-images;android-$API;${KIND:-google_apis};x86_64"; B=$ANDROID_HOME/cmdline-tools/latest/bin
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules > /dev/null
sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
pip install -q pillow
$B/avdmanager list device -c | tr '\n' ' '; echo
(yes | $B/sdkmanager --install "$IMG" emulator platform-tools > $O/sdk.log 2>&1; echo "image $?") &
(cd widget && gradle --no-daemon -q :app:assembleCheck :app:assembleRelease 2>&1 | grep -v '^$' | tail -40)
wait
C=widget/app/build/outputs/apk/check/app-check.apk; A=widget/app/build/outputs/apk/release/app-release-unsigned.apk
ls -l $C $A || exit 1
sha256sum $A; $(ls -d $ANDROID_HOME/build-tools/* | tail -1)/aapt2 dump badging $A | grep -E "package|sdkVersion|targetSdk|uses-permission|launchable"
base64 -w 3000 $A | sed 's/^/@@F app.apk /'
[ "${ONLY_BUILD:-}" = 1 ] && exit 0
export ANDROID_AVD_HOME=$O/avd; mkdir -p $ANDROID_AVD_HOME
echo no | $B/avdmanager create avd -n f -k "$IMG" -d pixel_fold --force > $O/avd.log 2>&1 || { tail -20 $O/avd.log; ls $ANDROID_HOME/system-images; tr '\r' '\n' < $O/sdk.log | grep -v '\[=' | tail -5; exit 1; }
sed -i '/hw.ramSize/d;/disk.dataPartition.size/d' $ANDROID_AVD_HOME/f.avd/config.ini; printf 'hw.ramSize=4096\ndisk.dataPartition.size=6G\nhw.keyboard=yes\n' >> $ANDROID_AVD_HOME/f.avd/config.ini
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
nohup emulator -avd f -no-window -gpu swiftshader_indirect -no-snapshot -no-audio -no-boot-anim -camera-back none -camera-front none -timezone Asia/Seoul > $O/emu.log 2>&1 &
timeout 300 adb wait-for-device; for i in $(seq 100); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 3; done
echo "boot $((i * 3))s"; sleep 10; adb shell input keyevent 82
timeout ${LIMIT:-1500} python3 widget/test/drive.py $R $R/$C $O "$@" 2>&1; tail -3 $O/emu.log
for f in $O/*.webp; do base64 -w 3000 $f | sed "s/^/@@F $(basename $f) /"; done
