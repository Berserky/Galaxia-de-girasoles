#!/usr/bin/env bash
# Only the isolated synthetic emulator; no staging/backend credentials.
set -uo pipefail
out=qa-artifacts/puck-paint-diagnostic
mkdir -p "$out"
gradle -p android --no-daemon connectedDebugAndroidTest \
 -PQA_APPLICATION_SUFFIX=.paintqa -PQA_EDGE_URL=http://127.0.0.1:18765 \
 -PQA_SUPABASE_PUBLISHABLE_KEY=qa_phase11 \
 '-Pandroid.testInstrumentationRunnerArguments.class=com.nuestragalaxia.companion.GalaxyDeviceClosureTest#visualEvolutionP5_realMomentsAndroidScreens_andPrivacy' \
 '-Pandroid.testInstrumentationRunnerArguments.puckPaintDiagnostic=true' 2>&1 | tee "$out/gradle.log"
rc=$?
# Capture exactly the test's sampled bitmaps, saved before density restoration.
for f in receipt.json first.png last.png; do
 if ! adb exec-out run-as com.nuestragalaxia.companion.paintqa cat "files/puck-paint-diagnostic/$f" > "$out/$f"; then
  rm -f "$out/$f"
  echo "Missing diagnostic $f" >&2
 fi
done
# A missing receipt is an evidence failure even if JUnit succeeded. Preserve original red.
if ((rc != 0)); then exit "$rc"; fi
test -s "$out/receipt.json" && test -s "$out/first.png" && test -s "$out/last.png"
