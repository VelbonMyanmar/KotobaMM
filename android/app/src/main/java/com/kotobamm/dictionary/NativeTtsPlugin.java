package com.kotobamm.dictionary;

import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name = "NativeTts")
public class NativeTtsPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean jaSupported = false;
    private String pendingText = null;
    private float pendingRate = 0.9f;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                int res = tts.setLanguage(Locale.JAPANESE);
                if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                    int resJp = tts.setLanguage(Locale.JAPAN);
                    jaSupported = (resJp != TextToSpeech.LANG_MISSING_DATA && resJp != TextToSpeech.LANG_NOT_SUPPORTED);
                } else {
                    jaSupported = true;
                }
                ttsReady = true;

                if (jaSupported && pendingText != null) {
                    tts.setSpeechRate(pendingRate);
                    tts.speak(pendingText, TextToSpeech.QUEUE_FLUSH, null, "kotoba_pending");
                    pendingText = null;
                }
            }
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        Float rateObj = call.getFloat("rate", 0.9f);
        float rate = rateObj != null ? Math.max(0.5f, Math.min(1.5f, rateObj)) : 0.9f;

        JSObject ret = new JSObject();
        if (text == null || text.trim().isEmpty()) {
            ret.put("status", "EMPTY");
            call.resolve(ret);
            return;
        }

        if (!ttsReady) {
            pendingText = text;
            pendingRate = rate;
            ret.put("status", "QUEUED");
            call.resolve(ret);
            return;
        }

        if (!jaSupported || tts == null) {
            ret.put("status", "FALLBACK");
            call.resolve(ret);
            return;
        }

        tts.setLanguage(Locale.JAPANESE);
        tts.setSpeechRate(rate);
        int res = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "kotoba_utt");
        ret.put("status", res == TextToSpeech.SUCCESS ? "OK" : "FALLBACK");
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
    }
}
