#!/usr/bin/env python3
"""Add the AndroidX Biometric dependency to the generated app/build.gradle."""
import sys

path = sys.argv[1] if len(sys.argv) > 1 else 'android/app/build.gradle'
src = open(path, encoding='utf-8').read()
if 'androidx.biometric' in src:
    print('biometric dependency already present')
    raise SystemExit(0)
idx = src.find('dependencies {')
if idx < 0:
    raise SystemExit('no dependencies block found')
insert = idx + len('dependencies {')
src = src[:insert] + "\n    implementation 'androidx.biometric:biometric:1.1.0'" + src[insert:]
open(path, 'w', encoding='utf-8').write(src)
print('biometric dependency added')
