package com.kotobamm.dictionary;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;
            JSObject res = new JSObject();
            res.put("versionCode", versionCode);
            res.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0.0");
            call.resolve(res);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Unable to read package version");
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String apkUrl = call.getString("apkUrl", "");
        if (apkUrl == null || apkUrl.isEmpty()) {
            call.reject("Missing apkUrl");
            return;
        }

        Context ctx = getContext();
        // On Android 8+, check Unknown App Sources permission FIRST and return cleanly so Settings isn't covered by a blocked install intent
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!ctx.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("needsPermission", true);
                call.resolve(res);
                return;
            }
        }

        new Thread(() -> {
            try {
                // Append cache-buster so GitHub CDN / proxies never serve an older APK with the same filename
                String sep = apkUrl.contains("?") ? "&" : "?";
                String currentUrl = apkUrl + sep + "dl=" + System.currentTimeMillis();
                HttpURLConnection conn = null;

                for (int hop = 0; hop < 6; hop++) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setUseCaches(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(120000);
                    conn.setRequestProperty("User-Agent", "KotobaMM-Android-Updater/1.8");
                    conn.setRequestProperty("Cache-Control", "no-cache, no-store");
                    if (currentUrl.contains("pinggy")) {
                        conn.setRequestProperty("X-Pinggy-No-Screen", "1");
                    }
                    conn.connect();
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String next = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (next != null && !next.isEmpty()) {
                            currentUrl = next;
                            continue;
                        }
                    }
                    break;
                }

                if (conn == null || conn.getResponseCode() >= 400) {
                    int c = conn != null ? conn.getResponseCode() : 0;
                    call.reject("Download HTTP " + c);
                    return;
                }

                // Clean up previous cached APK files before writing a fresh unique filename
                File cacheDir = ctx.getCacheDir();
                File[] existing = cacheDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        if (f.getName().startsWith("kotobamm-") && f.getName().endsWith(".apk")) {
                            f.delete();
                        }
                    }
                }

                int totalBytes = conn.getContentLength();
                File outFile = new File(cacheDir, "kotobamm-update-" + System.currentTimeMillis() + ".apk");

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    long downloaded = 0;
                    int lastPercent = -1;
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        downloaded += read;
                        if (totalBytes > 0) {
                            int pct = (int) ((downloaded * 100L) / totalBytes);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                notifyListeners("downloadProgress", prog);
                            }
                        }
                    }
                } finally {
                    conn.disconnect();
                }

                // Validate APK archive header ('PK') and reasonable file size (> 1 MB)
                if (!isValidApkFile(outFile)) {
                    outFile.delete();
                    call.reject("ဒေါင်းလုဒ်ဆွဲထားသော APK ဖိုင် မပြည့်စုံပါ — အင်တာနက်စစ်ပြီး ထပ်စမ်းကြည့်ပါ။");
                    return;
                }

                installApkFile(ctx, outFile);
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("needsPermission", false);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Update failed");
            }
        }).start();
    }

    private boolean isValidApkFile(File f) {
        if (!f.exists() || f.length() < 1_000_000L) {
            return false;
        }
        try (FileInputStream fis = new FileInputStream(f)) {
            int b1 = fis.read();
            int b2 = fis.read();
            return b1 == 'P' && b2 == 'K';
        } catch (Exception e) {
            return false;
        }
    }

    private void installApkFile(Context ctx, File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            ctx,
            ctx.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(installIntent);
    }
}
