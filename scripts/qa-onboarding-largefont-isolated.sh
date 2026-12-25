#!/usr/bin/env bash
set -euo pipefail
OUT=qa-artifacts/largefont-onboarding
mkdir -p "$OUT"
trap '
  adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true
  for side in portrait landscape; do
    adb pull "/sdcard/Download/NG-AUD-003-onboarding-largefont-${side}.png" "$OUT/${side}.png" >/dev/null 2>&1 || true
  done
' EXIT
adb logcat -c
gradle -p android --no-daemon :app:connectedDebugAndroidTest \
  -PQA_EDGE_URL=http://127.0.0.1:18765 \
  -PQA_SUPABASE_PUBLISHABLE_KEY=qa_largefont_isolated \
  -PQA_APPLICATION_SUFFIX=.largefontqa \
  '-Pandroid.testInstrumentationRunnerArguments.class=com.nuestragalaxia.companion.GalaxyOnboardingViewportTest#unpairedLargeFont_nativeScrollAndPairingValidation' \
  2>&1 | tee "$OUT/instrumentation.txt"
python3 - <<'PY'
import glob
from xml.etree import ElementTree as ET
cases=[]
for f in glob.glob('android/app/build/outputs/androidTest-results/**/TEST-*.xml',recursive=True):
    for e in ET.parse(f).getroot().iter('testcase'):
        cases.append((e.attrib.get('name'),e.attrib.get('classname'), any(e.find(s) is not None for s in ('failure','error','skipped'))))
assert cases==[('unpairedLargeFont_nativeScrollAndPairingValidation','com.nuestragalaxia.companion.GalaxyOnboardingViewportTest',False)],cases
print('GALAXY_LARGE_FONT_JUNIT=EXACTLY_ONCE')
PY
for side in portrait landscape; do
  adb pull "/sdcard/Download/NG-AUD-003-onboarding-largefont-${side}.png" "$OUT/${side}.png"
done
python3 scripts/qa-onboarding-image-check.py "$OUT/portrait.png" "$OUT/landscape.png" | tee "$OUT/screenshot-proof.txt"
adb logcat -d > "$OUT/logcat.txt"
python3 - <<'PY'
import json,re
from pathlib import Path
log=Path('qa-artifacts/largefont-onboarding/logcat.txt').read_text(errors='replace')
rows=[json.loads(l.split('GALAXY_LARGE_FONT_PAIRING=',1)[1]) for l in log.splitlines() if 'GALAXY_LARGE_FONT_PAIRING=' in l]
assert len(rows)==2 and {x['orientation'] for x in rows}=={'portrait','landscape'},rows
for x in rows:
    assert abs(x['fontScale']-1.3)<.01
    assert x['geometry']['bothVisible'] and x['geometry']['buttonHeight']>=40
    assert x['validation']['clicks']==[True] and x['validation']['invalid']==1
    assert x['validation']['submit']==0 and x['validation']['focused']=='pairCode' and x['validation']['empty']
for side in ('portrait','landscape'):
    assert 'GALAXY_LARGE_FONT_AX side='+side+' input=true button=true label=true' in log
Path('qa-artifacts/largefont-onboarding/receipt.json').write_text(json.dumps({'status':'VERIFIED_REAL_ANDROID_EMULATOR','scope':'unpaired; system font 1.3; no code or submit','orientations':rows},indent=2))
print('GALAXY_LARGE_FONT_RECEIPT=VERIFIED')
PY
