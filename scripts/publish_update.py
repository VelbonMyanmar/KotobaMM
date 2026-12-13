# -*- coding: utf-8 -*-
"""
One-command OTA Release Publisher for KotobaMM -> https://github.com/VelbonMyanmar/KotobaMM
Usage:
  npm run release
  python scripts/publish_update.py "ဗားရှင်းအသစ် ပြင်ဆင်ချက်မှတ်စု"
  python scripts/publish_update.py --no-bump
"""

import os
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8")

PROJ_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPDATER_TS = os.path.join(PROJ_DIR, "src", "lib", "appUpdater.ts")
BUILD_GRADLE = os.path.join(PROJ_DIR, "android", "app", "build.gradle")
REPO_URL = "https://github.com/VelbonMyanmar/KotobaMM.git"


def bump_versions():
    ts_text = open(UPDATER_TS, encoding="utf-8").read()
    code_m = re.search(r"APP_VERSION_CODE\s*=\s*(\d+)", ts_text)
    name_m = re.search(r"APP_VERSION_NAME\s*=\s*'([^']+)'", ts_text)
    old_code = int(code_m.group(1)) if code_m else 7
    old_name = name_m.group(1) if name_m else "1.4.2"

    new_code = old_code + 1
    parts = old_name.split(".")
    if len(parts) == 3 and parts[2].isdigit():
        parts[2] = str(int(parts[2]) + 1)
        new_name = ".".join(parts)
    else:
        new_name = f"{old_name}.1"

    ts_new = re.sub(
        r"APP_VERSION_CODE\s*=\s*\d+", f"APP_VERSION_CODE = {new_code}", ts_text
    )
    ts_new = re.sub(
        r"APP_VERSION_NAME\s*=\s*'[^']+'", f"APP_VERSION_NAME = '{new_name}'", ts_new
    )
    with open(UPDATER_TS, "w", encoding="utf-8") as f:
        f.write(ts_new)

    bg_text = open(BUILD_GRADLE, encoding="utf-8").read()
    bg_new = re.sub(r"versionCode\s+\d+", f"versionCode {new_code}", bg_text)
    bg_new = re.sub(r'versionName\s+"[^"]+"', f'versionName "{new_name}"', bg_new)
    with open(BUILD_GRADLE, "w", encoding="utf-8") as f:
        f.write(bg_new)

    print(f">> Bumped version: v{old_name} ({old_code}) -> v{new_name} ({new_code})")
    return new_code, new_name


def read_current_version():
    ts_text = open(UPDATER_TS, encoding="utf-8").read()
    code_m = re.search(r"APP_VERSION_CODE\s*=\s*(\d+)", ts_text)
    name_m = re.search(r"APP_VERSION_NAME\s*=\s*'([^']+)'", ts_text)
    return int(code_m.group(1)), name_m.group(1)


def main():
    args = [a for a in sys.argv[1:] if a != "--no-bump"]
    no_bump = "--no-bump" in sys.argv[1:]
    notes = (
        args[0]
        if args
        else "GitHub 24/7 အော်တိုအပ်ပဒိတ်စနစ်နှင့် မြန်မာဘာသာပြန် မွမ်းမံချက်များ ပါဝင်သော ဗားရှင်းသစ်။"
    )

    if no_bump:
        v_code, v_name = read_current_version()
        print(f">> Building current version v{v_name} (code {v_code})...")
    else:
        v_code, v_name = bump_versions()

    env = os.environ.copy()
    env["KOTOBAMM_RELEASE_NOTES"] = notes

    subprocess.run(
        [sys.executable, os.path.join(PROJ_DIR, "scripts", "build_mobile_packages.py")],
        cwd=PROJ_DIR,
        env=env,
        check=True,
    )

    if not os.path.exists(os.path.join(PROJ_DIR, ".git")):
        subprocess.run(["git", "init", "-b", "main"], cwd=PROJ_DIR, check=True)

    remotes = subprocess.check_output(["git", "remote"], cwd=PROJ_DIR, text=True).split()
    if "origin" not in remotes:
        subprocess.run(["git", "remote", "add", "origin", REPO_URL], cwd=PROJ_DIR, check=True)
    else:
        subprocess.run(["git", "remote", "set-url", "origin", REPO_URL], cwd=PROJ_DIR, check=True)

    subprocess.run(["git", "add", "-A"], cwd=PROJ_DIR, check=True)
    status = subprocess.check_output(["git", "status", "--porcelain"], cwd=PROJ_DIR, text=True).strip()
    if status:
        subprocess.run(
            ["git", "commit", "-m", f"Release KotobaMM v{v_name} (build {v_code})"],
            cwd=PROJ_DIR,
            check=True,
        )

    print(f">> Pushing KotobaMM v{v_name} to {REPO_URL} ...")
    subprocess.run(["git", "push", "-u", "origin", "main"], cwd=PROJ_DIR, check=True)

    # Also deploy the matching 24/7 iOS Offline PWA update to GitHub Pages (gh-pages branch)
    ios_pages_script = os.path.join(PROJ_DIR, "scripts", "publish_ios_pages.py")
    if os.path.exists(ios_pages_script):
        print(">> Updating 24/7 iOS Offline PWA on GitHub Pages (gh-pages)...")
        subprocess.run([sys.executable, ios_pages_script], cwd=PROJ_DIR, check=True)

    print(f"\nSUCCESS! KotobaMM v{v_name} is now LIVE 24/7 on GitHub Auto-Update (Android + iOS)!")


if __name__ == "__main__":
    main()
