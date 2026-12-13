# -*- coding: utf-8 -*-
"""
Builds and deploys the 24/7 Offline iOS / iPadOS / Web PWA to GitHub Pages
(branch: gh-pages -> https://velbonmyanmar.github.io/KotobaMM/)
without touching the main branch or local working tree.

Usage:
  python scripts/publish_ios_pages.py
  python scripts/publish_ios_pages.py --export   # re-export SQLite -> public/data/*.json.gz first
"""

import os
import shutil
import subprocess
import sys
import tempfile

sys.stdout.reconfigure(encoding="utf-8")

PROJ_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO_URL = "https://github.com/VelbonMyanmar/KotobaMM.git"
BASE_PATH = "/KotobaMM/"
PAGES_OUT = os.path.join(PROJ_DIR, "dist-pages")


def run(cmd, cwd=PROJ_DIR, env=None, shell=True):
    print(f">> {cmd}", flush=True)
    subprocess.run(cmd, cwd=cwd, env=env, shell=shell, check=True)


def main():
    do_export = "--export" in sys.argv[1:]
    gz_words = os.path.join(PROJ_DIR, "public", "data", "mobile-words.json.gz")
    if do_export or not os.path.exists(gz_words):
        print("=== [1/3] Exporting fresh gzipped offline dictionary bundle ===")
        subprocess.run(
            [sys.executable, os.path.join(PROJ_DIR, "scripts", "export_mobile_bundle.py")],
            cwd=PROJ_DIR,
            check=True,
        )

    print("=== [2/3] Building GitHub Pages PWA bundle (base=/KotobaMM/) ===")
    if os.path.exists(PAGES_OUT):
        shutil.rmtree(PAGES_OUT)

    env = os.environ.copy()
    env["VITE_BASE_PATH"] = BASE_PATH
    env["VITE_OUT_DIR"] = "dist-pages"

    run("npx tsc --noEmit", env=env)
    run("npm run build", env=env)

    # Ensure GitHub Pages serves dotfiles / SPA fallback cleanly
    open(os.path.join(PAGES_OUT, ".nojekyll"), "w").close()
    idx_src = os.path.join(PAGES_OUT, "index.html")
    if os.path.exists(idx_src):
        shutil.copyfile(idx_src, os.path.join(PAGES_OUT, "404.html"))

    # Safety check: remove any giant raw uncompressed .json files (>40 MB) from dist-pages/data/
    data_dir = os.path.join(PAGES_OUT, "data")
    if os.path.isdir(data_dir):
        for fn in os.listdir(data_dir):
            fp = os.path.join(data_dir, fn)
            if fn.endswith(".json") and not fn.endswith(".json.gz") and os.path.getsize(fp) > 20 * 1024 * 1024:
                print(f"  Removing large uncompressed {fn} (gzipped .gz already bundled)")
                os.remove(fp)

    total_bytes = 0
    for root, _, files in os.walk(PAGES_OUT):
        for fn in files:
            total_bytes += os.path.getsize(os.path.join(root, fn))
    print(f"  GitHub Pages bundle size: {total_bytes / 1024 / 1024:.2f} MB", flush=True)

    print("=== [3/3] Publishing orphan gh-pages branch to GitHub ===")
    with tempfile.TemporaryDirectory(prefix="kotobamm-ghpages-") as tmp_dir:
        # Copy dist-pages contents into clean temporary git repo
        for item in os.listdir(PAGES_OUT):
            src = os.path.join(PAGES_OUT, item)
            dst = os.path.join(tmp_dir, item)
            if os.path.isdir(src):
                shutil.copytree(src, dst)
            else:
                shutil.copy2(src, dst)

        run(["git", "init", "-b", "gh-pages"], cwd=tmp_dir, shell=False)
        run(["git", "config", "user.name", "KotobaMM Publisher"], cwd=tmp_dir, shell=False)
        run(["git", "config", "user.email", "kotobamm@users.noreply.github.com"], cwd=tmp_dir, shell=False)
        run(["git", "add", "-A"], cwd=tmp_dir, shell=False)
        run(["git", "commit", "-m", "Deploy KotobaMM 24/7 iOS Offline PWA to GitHub Pages"], cwd=tmp_dir, shell=False)
        run(["git", "remote", "add", "origin", REPO_URL], cwd=tmp_dir, shell=False)
        run(["git", "push", "--force", "origin", "gh-pages"], cwd=tmp_dir, shell=False)

    print("\nSUCCESS! KotobaMM iOS Offline PWA pushed to gh-pages!")
    print("Live URL: https://velbonmyanmar.github.io/KotobaMM/")


if __name__ == "__main__":
    main()
