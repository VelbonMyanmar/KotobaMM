package com.kotobamm.dictionary;

import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    private boolean justUpgraded = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Purge any stale WebView Service Worker & HTTP cache BEFORE Chromium WebView starts
        // whenever the installed APK versionCode changes, so updates apply on the very first launch!
        // Preserves Local Storage, IndexedDB, and databases (user bookmarks/history/settings).
        justUpgraded = purgeLegacyServiceWorkerOnUpgrade();

        registerPlugin(NativeTtsPlugin.class);
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        // Strictly disable fullscreen & edge-to-edge overlap so top status bar & bottom nav bar remain visible
        Window window = getWindow();
        if (window != null) {
            window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            window.addFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);
            WindowCompat.setDecorFitsSystemWindows(window, true);
            window.setStatusBarColor(0xFF0F172A);
            window.setNavigationBarColor(0xFF0F172A);
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setFitsSystemWindows(true);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView webView = getBridge().getWebView();
            WebSettings ws = webView.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);

            if (justUpgraded) {
                webView.clearCache(true);
            }

            // Intercept Android Hardware Back Key: navigate back inside app first; exit only at root!
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    webView.evaluateJavascript(
                        "(window.__handleKotobaBack ? window.__handleKotobaBack() : 'EXIT')",
                        result -> {
                            if (result != null && result.contains("HANDLED")) {
                                return;
                            }
                            finish();
                        }
                    );
                }
            });
        }
    }

    private boolean purgeLegacyServiceWorkerOnUpgrade() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            long currentCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;

            SharedPreferences prefs = getSharedPreferences("kotobamm_updater", MODE_PRIVATE);
            long lastCode = prefs.getLong("last_sw_purged_version_code", -1L);
            if (lastCode == currentCode) {
                return false;
            }

            String dataDir = getApplicationInfo().dataDir;
            File webViewRoot = new File(dataDir, "app_webview");
            String[] staleSubDirs = new String[] {
                "Service Worker",
                "Default/Service Worker",
                "Cache",
                "Default/Cache",
                "Code Cache",
                "Default/Code Cache",
                "GPUCache",
                "Default/GPUCache"
            };
            for (String rel : staleSubDirs) {
                deleteRecursively(new File(webViewRoot, rel));
            }
            // Also clean any leftover cached APK installers
            File cacheDir = getCacheDir();
            if (cacheDir != null && cacheDir.isDirectory()) {
                File[] cachedFiles = cacheDir.listFiles();
                if (cachedFiles != null) {
                    for (File f : cachedFiles) {
                        if (f.getName().endsWith(".apk")) {
                            f.delete();
                        }
                    }
                }
            }

            prefs.edit().putLong("last_sw_purged_version_code", currentCode).apply();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void deleteRecursively(File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        target.delete();
    }
}
