# -*- coding: utf-8 -*-
"""
1. Generates crisp PNG icons (180x180 apple-touch-icon, 192x192, 512x512) using pure Python.
2. Downloads Portable OpenJDK 21 and Google Android Commandline Tools into scratch/android-toolchain
   so we can compile a real, installable Android APK directly on Windows!
"""

import math
import os
import struct
import subprocess
import sys
import urllib.request
import zipfile
import zlib

sys.stdout.reconfigure(encoding="utf-8")

PROJ_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_DIR = os.path.join(PROJ_DIR, "public")
TOOLCHAIN_DIR = os.path.join(os.path.dirname(PROJ_DIR), "android-toolchain")
os.makedirs(TOOLCHAIN_DIR, exist_ok=True)
os.makedirs(PUBLIC_DIR, exist_ok=True)


def make_kotoba_png(size: int, out_path: str):
    """Generates a modern crimson-gradient rounded app icon with crisp emblem."""
    raw_rows = bytearray()
    center = (size - 1) / 2.0
    radius = size * 0.22

    for y in range(size):
        raw_rows.append(0)  # PNG filter type 0
        t = y / max(1, size - 1)
        # Gradient from #e11d48 (225, 29, 72) to #881337 (136, 19, 55)
        r_bg = int(225 * (1 - t) + 136 * t)
        g_bg = int(29 * (1 - t) + 19 * t)
        b_bg = int(72 * (1 - t) + 55 * t)

        for x in range(size):
            # Rounded square check
            dx = max(abs(x - center) - (size / 2.0 - radius), 0.0)
            dy = max(abs(y - center) - (size / 2.0 - radius), 0.0)
            dist = math.hypot(dx, dy)
            if dist > radius:
                raw_rows.extend((0, 0, 0, 0))
                continue

            # Inner decorative ring + minimalist "言 / K" bars
            ring_d = abs(math.hypot(x - center, y - center) - size * 0.36)
            nx = (x - center) / size
            ny = (y - center) / size

            # Draw stylized Kanji 言 (Kotoba) horizontal strokes + mouth box in crisp white!
            in_kanji = False
            # Top dot/short bar
            if abs(nx) <= 0.09 and -0.24 <= ny <= -0.19:
                in_kanji = True
            # Wide second bar
            elif abs(nx) <= 0.22 and -0.13 <= ny <= -0.075:
                in_kanji = True
            # Third bar
            elif abs(nx) <= 0.15 and -0.02 <= ny <= 0.025:
                in_kanji = True
            # Fourth bar
            elif abs(nx) <= 0.15 and 0.07 <= ny <= 0.115:
                in_kanji = True
            # Bottom 口 (mouth) rectangle outline
            elif (
                (abs(nx) <= 0.16 and 0.165 <= ny <= 0.28)
                and not (abs(nx) <= 0.105 and 0.205 <= ny <= 0.24)
            ):
                in_kanji = True

            if in_kanji:
                raw_rows.extend((255, 255, 255, 255))
            elif ring_d <= max(1.2, size * 0.014):
                raw_rows.extend((255, 205, 215, 95))
            else:
                raw_rows.extend((r_bg, g_bg, b_bg, 255))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw_rows), 9))
        + chunk(b"IEND", b"")
    )
    with open(out_path, "wb") as f:
        f.write(png_bytes)


def download_file(url: str, dest: str):
    if os.path.exists(dest) and os.path.getsize(dest) > 100000:
        print(f"  Already cached: {os.path.basename(dest)}")
        return
    print(f"  Downloading {url} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "KotobaMM-Builder"})
    with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as out:
        while True:
            buf = r.read(1024 * 512)
            if not buf:
                break
            out.write(buf)
    print(f"  Saved {os.path.basename(dest)} ({os.path.getsize(dest)/1024/1024:.1f} MB)")


def setup_toolchain():
    print("[1/3] Generating PNG icons for Android, iOS & PWA...")
    make_kotoba_png(180, os.path.join(PUBLIC_DIR, "apple-touch-icon.png"))
    make_kotoba_png(192, os.path.join(PUBLIC_DIR, "icon-192.png"))
    make_kotoba_png(512, os.path.join(PUBLIC_DIR, "icon-512.png"))

    print("[2/3] Setting up Portable OpenJDK 21...")
    jdk_zip = os.path.join(TOOLCHAIN_DIR, "jdk21.zip")
    jdk_extract = os.path.join(TOOLCHAIN_DIR, "jdk")
    download_file(
        "https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip", jdk_zip
    )
    if not os.path.exists(jdk_extract):
        os.makedirs(jdk_extract, exist_ok=True)
        with zipfile.ZipFile(jdk_zip) as zf:
            zf.extractall(jdk_extract)

    # Locate JAVA_HOME (inner folder containing bin/java.exe)
    java_home = jdk_extract
    for entry in os.listdir(jdk_extract):
        cand = os.path.join(jdk_extract, entry)
        if os.path.exists(os.path.join(cand, "bin", "java.exe")):
            java_home = cand
            break
    print("  JAVA_HOME =", java_home)

    print("[3/3] Setting up Google Android SDK Command-Line Tools...")
    cmd_zip = os.path.join(TOOLCHAIN_DIR, "cmdline-tools.zip")
    sdk_root = os.path.join(TOOLCHAIN_DIR, "sdk")
    latest_dir = os.path.join(sdk_root, "cmdline-tools", "latest")
    download_file(
        "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip",
        cmd_zip,
    )
    if not os.path.exists(latest_dir):
        tmp_ext = os.path.join(sdk_root, "cmdline-tools-tmp")
        os.makedirs(tmp_ext, exist_ok=True)
        with zipfile.ZipFile(cmd_zip) as zf:
            zf.extractall(tmp_ext)
        os.makedirs(os.path.join(sdk_root, "cmdline-tools"), exist_ok=True)
        os.rename(os.path.join(tmp_ext, "cmdline-tools"), latest_dir)

    env = os.environ.copy()
    env["JAVA_HOME"] = java_home
    env["ANDROID_HOME"] = sdk_root
    env["ANDROID_SDK_ROOT"] = sdk_root
    env["PATH"] = (
        os.path.join(java_home, "bin")
        + os.pathsep
        + os.path.join(latest_dir, "bin")
        + os.pathsep
        + env.get("PATH", "")
    )

    sdkmanager = os.path.join(latest_dir, "bin", "sdkmanager.bat")
    if not os.path.exists(os.path.join(sdk_root, "platforms", "android-35")):
        print("  Accepting Android SDK licenses & installing android-35 + build-tools 35.0.0...")
        yes_input = ("y\n" * 30).encode("ascii")
        subprocess.run(
            [sdkmanager, "--licenses"],
            input=yes_input,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.STDOUT,
            check=False,
        )
        subprocess.run(
            [sdkmanager, "platform-tools", "platforms;android-35", "build-tools;35.0.0"],
            input=yes_input,
            env=env,
            check=True,
        )

    # Save discovered paths for Gradle build script
    with open(os.path.join(TOOLCHAIN_DIR, "paths.txt"), "w", encoding="utf-8") as f:
        f.write(f"JAVA_HOME={java_home}\nANDROID_HOME={sdk_root}\n")
    print("Android Toolchain Ready!")


if __name__ == "__main__":
    setup_toolchain()
