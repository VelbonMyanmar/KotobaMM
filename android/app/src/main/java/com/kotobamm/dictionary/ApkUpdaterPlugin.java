package com.kotobamm.dictionary;

import android.content.Context;
import android.content.Intent;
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
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String apkUrl = call.getString("apkUrl", "");
        if (apkUrl == null || apkUrl.isEmpty()) {
            call.reject("Missing apkUrl");
            return;
        }

        new Thread(() -> {
            try {
                Context ctx = getContext();
                String currentUrl = apkUrl;
                HttpURLConnection conn = null;

                for (int hop = 0; hop < 5; hop++) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(90000);
                    conn.setRequestProperty("User-Agent", "KotobaMM-Android-Updater/1.4");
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

                int totalBytes = conn.getContentLength();
                File outFile = new File(ctx.getCacheDir(), "kotobamm-latest-update.apk");
                if (outFile.exists()) {
                    outFile.delete();
                }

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
                }

                installApkFile(ctx, outFile);
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Update failed");
            }
        }).start();
    }

    private void installApkFile(Context ctx, File apkFile) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!ctx.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
            }
        }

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
