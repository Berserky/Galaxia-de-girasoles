#!/usr/bin/env bash
set -euo pipefail
OUT=qa-artifacts/upgrade-retention
mkdir -p "$OUT"
PKG=com.nuestragalaxia.companion.upgradeqa
RUNNER="$PKG.test/androidx.test.runner.AndroidJUnitRunner"
TEST=com.nuestragalaxia.companion.GalaxyUpgradeRetentionTest#seedOrVerifyAcrossApkReplacement
BASE=baseline-source/android/app/build/outputs/apk
NEXT=android/app/build/outputs/apk
tool="$ANDROID_HOME/build-tools/36.0.0"
trap 'adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true' EXIT
# No target app exists before seed. Both app and test APKs use one debug key.
! adb shell pm path "$PKG" | grep -q '^package:'
! adb shell pm path com.nuestragalaxia.companion | grep -q '^package:'
for item in base next; do
  root="$BASE"; expected=39
  if [[ "$item" == next ]]; then root="$NEXT"; expected=40; fi
  apk="$root/debug/app-debug.apk"
  "$tool/aapt2" dump badging "$apk" > "$OUT/$item-badging.txt"
  grep -E "^package: name='$PKG' versionCode='$expected'" "$OUT/$item-badging.txt"
  "$tool/apksigner" verify --verbose --print-certs "$apk" > "$OUT/$item-signature.txt"
  sha256sum "$apk" > "$OUT/$item-apk.sha256"
done
grep 'Signer #1 certificate SHA-256 digest:' "$OUT/base-signature.txt" > "$OUT/base-cert.txt"
grep 'Signer #1 certificate SHA-256 digest:' "$OUT/next-signature.txt" > "$OUT/next-cert.txt"
cmp "$OUT/base-cert.txt" "$OUT/next-cert.txt"
# Disconnect emulator network (loopback fixture remains reachable locally).
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
[[ "$(adb shell settings get global airplane_mode_on | tr -d '\r')" == 1 ]]
for n in $(seq 1 15); do
  adb shell dumpsys connectivity > "$OUT/network.txt"
  if grep -Eiq 'Active default network: (none|null)' "$OUT/network.txt"; then break; fi
  sleep 1
done
grep -Eiq 'Active default network: (none|null)' "$OUT/network.txt"

adb shell input keyevent 82
adb logcat -c
stage() {
  local name="$1" root="$2" flag="$3"
  adb install $flag "$root/debug/app-debug.apk" | tee "$OUT/$name-install.txt"
  grep -q '^Success' "$OUT/$name-install.txt"
  adb install -t $flag "$root/androidTest/debug/app-debug-androidTest.apk" | tee "$OUT/$name-test-install.txt"
  grep -q '^Success' "$OUT/$name-test-install.txt"
  adb shell am instrument -w -r -e class "$TEST" -e upgradeStage "$name" "$RUNNER" | tee "$OUT/$name-instrumentation.txt"
  grep -Fq 'OK (1 test)' "$OUT/$name-instrumentation.txt"
  ! grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED' "$OUT/$name-instrumentation.txt"
  adb shell dumpsys package "$PKG" > "$OUT/$name-package.txt"
}
stage seed "$BASE" ""
adb shell am force-stop "$PKG"
# No uninstall, pm clear, app-data restore or re-seed before verify.
stage verify "$NEXT" "-r"
adb logcat -d > "$OUT/logcat.txt"
python3 - <<'PY'
from pathlib import Path
import json,re
out=Path('qa-artifacts/upgrade-retention')
rows=[json.loads(line.split('GALAXY_UPGRADE_STAGE=',1)[1]) for line in (out/'logcat.txt').read_text(errors='replace').splitlines() if 'GALAXY_UPGRADE_STAGE=' in line]
assert len(rows)==2,rows
old,new=rows
assert (old['stage'],new['stage'])==('seed','verify')
assert (old['versionCode'],new['versionCode'])==(39,40)
assert (old['versionName'],new['versionName'])==('4.1.2','5.0.0')
assert old['package']==new['package']=='com.nuestragalaxia.companion.upgradeqa'
assert old['uid']==new['uid'] and old['firstInstallTime']==new['firstInstallTime'] and old['firstInstallTime']>0
for row in rows:
    assert all(row[k] is True for k in ['credential','widget','theme','unsentDraft']) and row['sends']==0
(out/'receipt.json').write_text(json.dumps({'status':'VERIFIED_ISOLATED_DEBUG_UPGRADE','scope':'same debug certificate and isolated package; no production APK or backend; native Keystore credential, widget selection/order, WebView theme and unsent draft','stages':rows},indent=2))
print('GALAXY_UPGRADE_RECEIPT=VERIFIED_ISOLATED_DEBUG_UPGRADE')
PY
