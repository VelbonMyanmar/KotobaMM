package com.kotobamm.dictionary;

import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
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
}
