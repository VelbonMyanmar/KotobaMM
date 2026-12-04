# -*- coding: utf-8 -*-
"""
Builds:
  1. Production web bundle (npm run build)
  2. Capacitor Android & iOS native projects + custom KotobaMM PNG app icons
  3. Signed Release Android APK -> releases/KotobaMM-Android-v1.0.0.apk
  4. Complete iOS Xcode Project Archive -> releases/KotobaMM-iOS-Xcode-Project.zip
"""

import os
import shutil
import subprocess
import sys
import zipfile

sys.stdout.reconfigure(encoding="utf-8")

PROJ_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLCHAIN_DIR = os.path.join(os.path.dirname(PROJ_DIR), "android-toolchain")
RELEASES_DIR = os.path.join(PROJ_DIR, "releases")
os.makedirs(RELEASES_DIR, exist_ok=True)

# Read JAVA_HOME & ANDROID_HOME from toolchain setup
paths = {}
with open(os.path.join(TOOLCHAIN_DIR, "paths.txt"), encoding="utf-8") as f:
    for line in f:
        if "=" in line:
            k, v = line.strip().split("=", 1)
            paths[k] = v

JAVA_HOME = paths["JAVA_HOME"]
ANDROID_HOME = paths["ANDROID_HOME"]

env = os.environ.copy()
env["JAVA_HOME"] = JAVA_HOME
env["ANDROID_HOME"] = ANDROID_HOME
env["ANDROID_SDK_ROOT"] = ANDROID_HOME
env["PATH"] = (
    os.path.join(JAVA_HOME, "bin")
    + os.pathsep
    + os.path.join(ANDROID_HOME, "platform-tools")
    + os.pathsep
    + env.get("PATH", "")
)


def run_cmd(cmd, cwd=PROJ_DIR):
    print(f">> Running: {cmd}")
    subprocess.run(cmd, cwd=cwd, env=env, shell=True, check=True)


def install_custom_icons():
    icon_512 = os.path.join(PROJ_DIR, "public", "icon-512.png")
    icon_192 = os.path.join(PROJ_DIR, "public", "icon-192.png")

    # Replace Android mipmap launcher PNGs so installed APK shows KotobaMM crimson emblem
    res_dir = os.path.join(PROJ_DIR, "android", "app", "src", "main", "res")
    if os.path.exists(res_dir):
        for folder in os.listdir(res_dir):
            if folder.startswith("mipmap-") and folder != "mipmap-anydpi-v26":
                f_path = os.path.join(res_dir, folder)
                for target_name in [
                    "ic_launcher.png",
                    "ic_launcher_round.png",
                    "ic_launcher_foreground.png",
                ]:
                    tp = os.path.join(f_path, target_name)
                    if os.path.exists(tp):
                        shutil.copyfile(icon_192, tp)
        # Remove adaptive placeholder XML if present so crisp PNG renders directly
        anydpi = os.path.join(res_dir, "mipmap-anydpi-v26")
        if os.path.exists(anydpi):
            shutil.rmtree(anydpi)

    # Replace iOS AppIcon 1024/512 PNG
    ios_icon_dir = os.path.join(
        PROJ_DIR, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset"
    )
    if os.path.exists(ios_icon_dir):
        for fn in os.listdir(ios_icon_dir):
            if fn.endswith(".png"):
                shutil.copyfile(icon_512, os.path.join(ios_icon_dir, fn))


def build_all():
    print("=== [1/5] Building Web & Standalone Bundle ===")
    run_cmd("npx tsc --noEmit")
    run_cmd("npm run build")

    print("=== [2/5] Initializing & Syncing Capacitor Android & iOS ===")
    if not os.path.exists(os.path.join(PROJ_DIR, "android")):
        run_cmd("npx cap add android")
    if not os.path.exists(os.path.join(PROJ_DIR, "ios")):
        run_cmd("npx cap add ios")

    run_cmd("npx cap copy android")
    run_cmd("npx cap copy ios")
    install_custom_icons()

    # Ensure local.properties in android/ points cleanly to ANDROID_HOME
    sdk_escaped = ANDROID_HOME.replace("\\", "\\\\")
    with open(
        os.path.join(PROJ_DIR, "android", "local.properties"), "w", encoding="utf-8"
    ) as f:
        f.write(f"sdk.dir={sdk_escaped}\n")

    print("=== [3/5] Compiling Android Release APK via Gradle ===")
    android_dir = os.path.join(PROJ_DIR, "android")
    run_cmd("gradlew.bat assembleRelease", cwd=android_dir)

    unsigned_apk = os.path.join(
        android_dir,
        "app",
        "build",
        "outputs",
        "apk",
        "release",
        "app-release-unsigned.apk",
    )

    print("=== [4/5] Signing & Zipaligning Release APK ===")
    keystore = os.path.join(TOOLCHAIN_DIR, "kotobamm-release.jks")
    if not os.path.exists(keystore):
        keytool = os.path.join(JAVA_HOME, "bin", "keytool.exe")
        subprocess.run(
            [
                keytool,
                "-genkeypair",
                "-v",
                "-keystore",
                keystore,
                "-alias",
                "kotobamm",
                "-keyalg",
                "RSA",
                "-keysize",
                "2048",
                "-validity",
                "10000",
                "-storepass",
                "kotobamm123",
                "-keypass",
                "kotobamm123",
                "-dname",
                "CN=KotobaMM, OU=Dictionary, O=KotobaMM, L=Yangon, S=Yangon, C=MM",
            ],
            env=env,
            check=True,
        )

    build_tools_dir = os.path.join(ANDROID_HOME, "build-tools", "35.0.0")
    zipalign = os.path.join(build_tools_dir, "zipalign.exe")
    apksigner = os.path.join(build_tools_dir, "apksigner.bat")

    aligned_apk = os.path.join(TOOLCHAIN_DIR, "app-release-aligned.apk")
    if os.path.exists(aligned_apk):
        os.remove(aligned_apk)

    subprocess.run([zipalign, "-v", "-p", "4", unsigned_apk, aligned_apk], env=env, check=True)

    final_apk = os.path.join(RELEASES_DIR, "KotobaMM-Android-v1.0.0.apk")
    subprocess.run(
        [
            apksigner,
            "sign",
            "--v1-signing-enabled",
            "true",
            "--v2-signing-enabled",
            "true",
            "--v3-signing-enabled",
            "true",
            "--ks",
            keystore,
            "--ks-key-alias",
            "kotobamm",
            "--ks-pass",
            "pass:kotobamm123",
            "--key-pass",
            "pass:kotobamm123",
            "--out",
            final_apk,
            aligned_apk,
        ],
        env=env,
        check=True,
    )
    subprocess.run([apksigner, "verify", "--verbose", final_apk], env=env, check=True)

    # Verify launchable-activity is explicitly recognized by Android PackageParser / aapt2!
    aapt2 = os.path.join(build_tools_dir, "aapt2.exe")
    badging = subprocess.check_output([aapt2, "dump", "badging", final_apk], text=True, encoding="utf-8")
    for line in badging.splitlines():
        if line.startswith("launchable-activity:"):
            print("  VERIFIED LAUNCHER:", line)
            break
    else:
        raise RuntimeError("FATAL: APK has no launchable-activity!")
    print(f"  Signed Android APK Ready: {final_apk} ({os.path.getsize(final_apk)/1024/1024:.2f} MB)")

    print("=== [5/5] Packaging iOS Capacitor Xcode Project ZIP ===")
    ios_zip = os.path.join(RELEASES_DIR, "KotobaMM-iOS-Xcode-Project.zip")
    with zipfile.ZipFile(ios_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        ios_dir = os.path.join(PROJ_DIR, "ios")
        for root, _, files in os.walk(ios_dir):
            for fn in files:
                abs_p = os.path.join(root, fn)
                rel_p = os.path.relpath(abs_p, PROJ_DIR)
                zf.write(abs_p, rel_p)
        zf.write(
            os.path.join(PROJ_DIR, "capacitor.config.json"), "capacitor.config.json"
        )
        wf_path = os.path.join(PROJ_DIR, ".github", "workflows", "build-mobile.yml")
        if os.path.exists(wf_path):
            zf.write(wf_path, ".github/workflows/build-mobile.yml")

    print(f"  iOS Xcode Project ZIP Ready: {ios_zip} ({os.path.getsize(ios_zip)/1024/1024:.2f} MB)")

    # Write version.json dynamically from android/app/build.gradle for GitHub 24/7 OTA Auto-Updater!
    import json, re
    bg_text = open(os.path.join(PROJ_DIR, "android", "app", "build.gradle"), encoding="utf-8").read()
    vc_m = re.search(r"versionCode\s+(\d+)", bg_text)
    vn_m = re.search(r'versionName\s+"([^"]+)"', bg_text)
    notes = env.get(
        "KOTOBAMM_RELEASE_NOTES",
        "GitHub 24/7 အော်တိုအပ်ပဒိတ်စနစ်နှင့် မြန်မာဘာသာပြန် မွမ်းမံချက်များ ပါဝင်သော ဗားရှင်းသစ်။",
    )
    v_meta = {
        "versionCode": int(vc_m.group(1)) if vc_m else 7,
        "versionName": vn_m.group(1) if vn_m else "1.4.2",
        "apkUrl": "https://raw.githubusercontent.com/VelbonMyanmar/KotobaMM/main/releases/KotobaMM-Android-v1.0.0.apk",
        "releaseNotesMm": notes,
    }
    with open(os.path.join(RELEASES_DIR, "version.json"), "w", encoding="utf-8") as vf:
        json.dump(v_meta, vf, ensure_ascii=False, indent=2)

    print("\nALL MOBILE PACKAGES BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    build_all()
