#!/bin/sh
# Køres af CI i mappen android/ med en startet emulator. Viser appens egen log, hvis testen fejler.
./gradlew :app:connectedDebugAndroidTest --no-daemon && exit 0
cat app/build/outputs/androidTest-results/connected/debug/*.xml
adb shell dumpsys webviewupdate | head -20
adb logcat -d |
  grep -E ' (Capacitor|Capacitor/[A-Za-z]*|chromium|AndroidRuntime|ActivityTaskManager) *: |ANR in|Killing .*noegleskab' |
  cut -c1-400 | tail -120
exit 1
