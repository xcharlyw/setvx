#!/usr/bin/env python3
"""CI gate for the App Store privacy manifests.

- The watch-face complication (targets/watch-widget) ships its own valid
  PrivacyInfo.xcprivacy (no tracking, no collected data).
- The iPhone manifest is generated from ios.privacyManifests in app.config.ts
  at prebuild; run this AFTER `expo prebuild` so ios/SetVX/PrivacyInfo.xcprivacy
  exists. It must declare UserDefaults with reason CA92.1.
- The WATCH APP gets that same iPhone manifest: React Native's privacy
  aggregation (Podfile, run by `pod install`) adds it to every application
  target, and the watch app is one. So targets/watch must NOT contain its own
  PrivacyInfo.xcprivacy, otherwise the archive fails with "Multiple commands
  produce .../SetVXWatch.app/PrivacyInfo.xcprivacy". TimerStore.swift's
  UserDefaults use (CA92.1) is covered by the iPhone manifest.
- assets/icon.png must be 1024x1024 RGB without an alpha channel.
"""
import os
import plistlib
import struct
import sys

errors = []


def load(path):
    try:
        with open(path, "rb") as f:
            return plistlib.load(f)
    except FileNotFoundError:
        errors.append(f"{path}: missing")
    except Exception as e:  # noqa: BLE001
        errors.append(f"{path}: not a valid plist ({e})")
    return None


def declared(plist):
    return {t["NSPrivacyAccessedAPIType"]: t.get("NSPrivacyAccessedAPITypeReasons", []) for t in plist.get("NSPrivacyAccessedAPITypes", [])}


if os.path.exists("targets/watch/PrivacyInfo.xcprivacy"):
    errors.append(
        "targets/watch/PrivacyInfo.xcprivacy must not exist: React Native's aggregation already copies the iPhone manifest into the watch app, "
        "a second file breaks the archive (Multiple commands produce PrivacyInfo.xcprivacy)"
    )

for path in ["targets/watch-widget/PrivacyInfo.xcprivacy", "ios/SetVX/PrivacyInfo.xcprivacy"]:
    p = load(path)
    if p is None:
        continue
    if p.get("NSPrivacyTracking") is not False:
        errors.append(f"{path}: NSPrivacyTracking must be false")
    if p.get("NSPrivacyCollectedDataTypes", []) != []:
        errors.append(f"{path}: SetVX collects no data, NSPrivacyCollectedDataTypes must be empty")
    if path == "ios/SetVX/PrivacyInfo.xcprivacy":
        reasons = declared(p).get("NSPrivacyAccessedAPICategoryUserDefaults", [])
        if "CA92.1" not in reasons:
            errors.append(f"{path}: UserDefaults needs reason CA92.1")

with open("assets/icon.png", "rb") as f:
    head = f.read(26)
w, h, depth, color_type = struct.unpack(">IIBB", head[16:26])
if (w, h) != (1024, 1024):
    errors.append(f"assets/icon.png is {w}x{h}, must be 1024x1024")
if color_type in (4, 6):
    errors.append("assets/icon.png has an alpha channel (App Store rejects it)")

if errors:
    print("\n".join(f"::error::{e}" for e in errors))
    sys.exit(1)
print("Privacy manifests and app icon OK")
