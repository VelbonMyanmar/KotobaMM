import React, { useEffect, useState } from 'react';
import {
  Apple,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  Globe,
  QrCode,
  Share,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { type DownloadInfo, fetchDownloadInfo } from '../lib/api';
import {
  APP_VERSION_NAME,
  GITHUB_APK_URL,
  GITHUB_IOS_ZIP_URL,
  GITHUB_PAGES_IOS_URL,
} from '../lib/appUpdater';

interface AppDownloadModalProps {
  open: boolean;
  onClose: () => void;
}

export const AppDownloadModal: React.FC<AppDownloadModalProps> = ({ open, onClose }) => {
  const [info, setInfo] = useState<DownloadInfo | null>(null);
  const [selectedHost, setSelectedHost] = useState<string>('github');
  const [apkQrDataUrl, setApkQrDataUrl] = useState<string>('');
  const [iosQrDataUrl, setIosQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loadInfo = async (retryCount = 0) => {
      const res = await fetchDownloadInfo();
      setInfo(res);
      setSelectedHost((prev) => prev || 'github');

      // If tunnel is still warming up on initial server start, poll once more
      if (res && !res.publicUrl && retryCount < 3) {
        timer = setTimeout(() => void loadInfo(retryCount + 1), 2500);
      }
    };

    void loadInfo();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !selectedHost) return;
    void (async () => {
      try {
        const targetApkUrl =
          selectedHost === 'github'
            ? GITHUB_APK_URL
            : `${selectedHost}/downloads/KotobaMM-Android.apk`;
        const targetIosUrl =
          selectedHost === 'github' ? GITHUB_PAGES_IOS_URL : selectedHost;
        const apkQr = await QRCode.toDataURL(targetApkUrl, { width: 172, margin: 1 });
        const iosQr = await QRCode.toDataURL(targetIosUrl, {
          width: 172,
          margin: 1,
        });
        setApkQrDataUrl(apkQr);
        setIosQrDataUrl(iosQr);
      } catch {
        // Ignore
      }
    })();
  }, [open, selectedHost, info]);

  if (!open) return null;

  const hostOptions: Array<{ label: string; url: string; isPublic: boolean }> = [
    {
      label: 'GitHub 24/7 Cloud လင့် (ကွန်ပျူတာပိတ်ထားလည်း အချိန်မရွေးဒေါင်းနိုင်သည်)',
      url: 'github',
      isPublic: true,
    },
  ];
  if (info?.publicUrl) {
    hostOptions.push({
      label: 'Internet HTTPS လင့် (VPN / Mobile Data / Wi-Fi အားလုံးရသည်)',
      url: info.publicUrl,
      isPublic: true,
    });
  }
  for (const lan of info?.lanUrls || []) {
    hostOptions.push({
      label: `Wi-Fi တူ လင့် (${lan.replace('http://', '')})`,
      url: lan,
      isPublic: false,
    });
  }

  const activeBase = selectedHost || 'github';
  const apkDirectUrl =
    activeBase === 'github' ? GITHUB_APK_URL : `${activeBase}/downloads/KotobaMM-Android.apk`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(apkDirectUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4 sm:p-6 tabular-nums">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl modal-glass p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
              <Smartphone className="w-5 h-5 text-rose-600" />
              KotobaMM Mobile App ဒေါင်းလုဒ်စင်တာ (Android & iOS)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-mm mt-0.5">
              ဂျပန်အသံထွက် (Native TTS)၊ JLPT N5–N1 ဝေါဟာရ + ခန်းဂျိ၊ စုတ်ချက်ဆွဲနည်း ၃,၂၀၀ နှင့် ဝါကျများ 100% Offline ပါဝင်ပြီးဖြစ်ပါသည်။
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* QR Connection Mode Selector (Public HTTPS Tunnel vs Local Wi-Fi) */}
        {hostOptions.length > 0 && (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mm flex items-center gap-1.5">
                {info?.publicUrl ? (
                  <Globe className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Wifi className="w-4 h-4 text-amber-500" />
                )}
                QR Code ချိတ်ဆက်မှုလမ်းကြောင်း ရွေးချယ်ရန်:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {hostOptions.map((opt) => (
                  <button
                    key={opt.url}
                    type="button"
                    onClick={() => setSelectedHost(opt.url)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
                      activeBase === opt.url
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
              <a
                href={apkDirectUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-emerald-700 dark:text-emerald-400 truncate underline"
              >
                {apkDirectUrl}
              </a>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer font-mm"
              >
                <Copy className="w-3 h-3" />
                {copied ? 'ကူးယူပြီး ✓' : 'လင့်ကူးမည်'}
              </button>
            </div>
          </div>
        )}

        {/* Two Columns: Android APK + iOS App */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. ANDROID APK CARD */}
          <div className="rounded-3xl border-2 border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                  <Smartphone className="w-3.5 h-3.5" />
                  Android APK (v{APP_VERSION_NAME})
                </span>
                {info?.androidApkReady && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Ready {info.androidApkSizeMb ? `(${info.androidApkSizeMb} MB)` : ''}
                  </span>
                )}
              </div>

              <h3 className="text-base font-bold text-slate-900 dark:text-white font-mm">
                Android ဖုန်းများအတွက် တိုက်ရိုက်သွင်းယူနိုင်သော APK
              </h3>

              <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 font-mm">
                <li>• Native Android ဂျပန်အသံထွက် (TTS) နှင့် Audio Stream နှစ်မျိုးလုံးပါဝင်သည်</li>
                <li>• စာလုံး ၂၃,၇၀၀+၊ ခန်းဂျိစုတ်ချက် Animation နှင့် JLPT N5–N1 Offline ပါဝင်သည်</li>
                <li>• VPN ဖွင့်ထားလျှင်လည်း Internet HTTPS QR လင့်ဖြင့် တိုက်ရိုက်ဒေါင်းနိုင်သည်</li>
              </ul>

              {apkQrDataUrl && (
                <div className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
                  <img
                    src={apkQrDataUrl}
                    alt="Android APK Download QR"
                    className="w-28 h-28 rounded-lg shrink-0"
                  />
                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 font-mm">
                    <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                      ဖုန်းကင်မရာဖြင့် ဖတ်၍ APK ဒေါင်းရန်
                    </div>
                    <div>
                      QR ဖတ်ပြီး ပွင့်လာသော စာမျက်နှာတွင် <strong>Enter Site</strong> ခလုတ်ပေါ်လာပါက တစ်ချက်နှိပ်လိုက်ရုံဖြင့် <code>KotobaMM-Android.apk</code> တိုက်ရိုက် ဒေါင်းလုဒ်ဆွဲပေးပါမည်။
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <a
                href={apkDirectUrl}
                download={`KotobaMM-Android-v${APP_VERSION_NAME}.apk`}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3.5 text-sm font-extrabold shadow-sm transition font-mm"
              >
                <Download className="w-4 h-4" />
                Android APK ဒေါင်းလုဒ်ဆွဲရန် {info?.androidApkSizeMb ? `(${info.androidApkSizeMb} MB)` : ''}
              </a>
            </div>
          </div>

          {/* 2. iOS (iPhone / iPad) CARD */}
          <div className="rounded-3xl border-2 border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/30 dark:bg-indigo-950/15 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-bold">
                  <Apple className="w-3.5 h-3.5" />
                  iOS (iPhone & iPad)
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 dark:text-indigo-400">
                  <CheckCircle2 className="w-4 h-4" />
                  24/7 Cloud Offline PWA
                </span>
              </div>

              <h3 className="text-base font-bold text-slate-900 dark:text-white font-mm">
                iPhone နှင့် iPad အတွက် 24/7 Offline App သွင်းရန်
              </h3>

              <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5 font-mm">
                <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5" />
                  iPhone Safari ဖြင့် ၃ ဆင့်တည်း သွင်းယူရန် (PC ပိတ်ထားလည်း 24/7 ရသည်):
                </div>
                <ol className="text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside space-y-0.5">
                  <li>
                    အောက်ပါ QR ဖတ်၍ (သို့) <code className="font-mono text-indigo-600 dark:text-indigo-400">velbonmyanmar.github.io/KotobaMM</code> ကို <strong>Safari</strong> ဖြင့် ဖွင့်ပါ။
                  </li>
                  <li>
                    Safari အောက်ခြေရှိ <strong>Share (↑)</strong> ခလုတ်ကို နှိပ်ပါ။
                  </li>
                  <li>
                    <strong>Add to Home Screen → Add</strong> နှိပ်လိုက်ပါက Home Screen တွင် App အစစ်အဖြစ် ပေါ်လာပြီး Offline သုံးနိုင်ပါပြီ!
                  </li>
                </ol>
              </div>

              {iosQrDataUrl && (
                <div className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
                  <img
                    src={iosQrDataUrl}
                    alt="iOS Open QR"
                    className="w-28 h-28 rounded-lg shrink-0"
                  />
                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 font-mm">
                    <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                      iPhone ကင်မရာဖြင့် ဖတ်၍ ဖွင့်ရန်
                    </div>
                    <div>
                      24/7 GitHub Pages HTTPS လင့်ဖြစ်သဖြင့် PC ပိတ်ထားလည်း အချိန်မရွေး ဖွင့်သွင်းနိုင်ပြီး 100% Offline အလုပ်လုပ်ပါသည်။
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <a
                href={GITHUB_PAGES_IOS_URL}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-3 text-sm font-extrabold shadow-sm transition font-mm"
              >
                <Apple className="w-4 h-4" />
                iPhone / iPad 24/7 Offline App ဖွင့်ရန် (GitHub Pages)
              </a>

              <a
                href="/downloads/KotobaMM-iOS.mobileconfig"
                download="KotobaMM-iOS.mobileconfig"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 px-4 py-2.5 text-xs font-bold transition font-mm"
              >
                <Download className="w-4 h-4" />
                iOS Home Screen Profile (.mobileconfig) ဒေါင်းရန်
              </a>

              <a
                href={activeBase === 'github' ? GITHUB_IOS_ZIP_URL : '/downloads/KotobaMM-iOS-Xcode-Project.zip'}
                download="KotobaMM-iOS-Xcode-Project.zip"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 px-4 py-2.5 text-xs font-bold transition font-mm"
              >
                <FileArchive className="w-4 h-4" />
                Native iOS Capacitor Xcode Project (.zip) ဒေါင်းရန်{' '}
                {info?.iosSourceZipSizeMb ? `(${info.iosSourceZipSizeMb} MB)` : ''}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
