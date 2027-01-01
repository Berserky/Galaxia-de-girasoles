#!/usr/bin/env bash
# Synthetic isolated AVD only. Explicit lifecycle prevents Gradle auto-uninstall.
set -euo pipefail
out=qa-artifacts/puck-paint-diagnostic
mkdir -p "$out"
app=com.nuestragalaxia.companion.paintqa
runner="$app.test/androidx.test.runner.AndroidJUnitRunner"
nonce=$(python3 -c 'import secrets; print(secrets.token_hex(16))')
echo "$nonce" > "$out/nonce"
# Fail closed on physical device or pre-existing package.
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
if adb shell pm path "$app" | grep -q '^package:'; then echo "Unexpected existing QA package" >&2; exit 2; fi
adb install android/app/build/outputs/apk/debug/app-debug.apk
adb install android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell pm list instrumentation | tr -d '\r' | tee "$out/instrumentation.txt"
grep -Fx "instrumentation:$runner (target=$app)" "$out/instrumentation.txt"
# Preserve evidence and clean up only this isolated package after collection, even if test fails.
rc=0
adb shell am instrument -w -r -e class com.nuestragalaxia.companion.GalaxyDeviceClosureTest#visualEvolutionP5_realMomentsAndroidScreens_andPrivacy -e puckPaintDiagnostic true -e puckTransferNonce "$nonce" "$runner" | tee "$out/instrumentation.log" || rc=$?
adb logcat -d -s PuckPaintProof:I '*:S' > "$out/receipt.logcat"
adb logcat -d > "$out/logcat.txt"
for f in receipt.json first.png last.png; do
    if ! adb exec-out run-as "$app" cat "files/puck-paint-diagnostic/$f" > "$out/$f"; then rc=2; fi
done
python3 scripts/puck-paint-validate.py "$out" "$nonce" | tee "$out/validation.json" || rc=2
if ! grep -Fq 'OK (1 test)' "$out/instrumentation.log" || grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_RESULT: shortMsg=' "$out/instrumentation.log"; then rc=2; fi
adb uninstall "$app.test" | tee "$out/uninstall-test.log" || rc=2
adb uninstall "$app" | tee "$out/uninstall-app.log" || rc=2
if adb shell pm path "$app" | grep -q '^package:'; then rc=2; fi
exit "$rc"
