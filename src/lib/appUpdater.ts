import { registerPlugin } from '@capacitor/core';

export const APP_VERSION_CODE = 15;
export const APP_VERSION_NAME = '1.8.3';

export const GITHUB_REPO_URL = 'https://github.com/VelbonMyanmar/KotobaMM';
export const GITHUB_PAGES_IOS_URL = 'https://velbonmyanmar.github.io/KotobaMM/';
export const GITHUB_VERSION_URL =
  'https://raw.githubusercontent.com/VelbonMyanmar/KotobaMM/main/releases/version.json';
export const GITHUB_APK_URL =
  'https://raw.githubusercontent.com/VelbonMyanmar/KotobaMM/main/releases/KotobaMM-Android-v1.0.0.apk';
export const GITHUB_IOS_ZIP_URL =
  'https://raw.githubusercontent.com/VelbonMyanmar/KotobaMM/main/releases/KotobaMM-iOS-Xcode-Project.zip';

export interface RemoteVersionInfo {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  releaseNotesMm: string;
}

export interface AutoUpdateResult {
  ok: boolean;
  needsPermission?: boolean;
}

interface ApkUpdaterPluginInterface {
  getAppVersion(): Promise<{ versionCode: number; versionName: string }>;
  downloadAndInstall(options: { apkUrl: string }): Promise<AutoUpdateResult>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: { percent: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const ApkUpdater = registerPlugin<ApkUpdaterPluginInterface>('ApkUpdater');

const DEFAULT_UPDATE_ENDPOINTS = [
  GITHUB_VERSION_URL,
  '/api/app-version',
  'http://192.168.100.17:3001/api/app-version',
];

export function isNativeAndroidApp(): boolean {
  const cap = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }
  ).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
}

/**
 * Reads the TRUE installed Android PackageManager versionCode when running inside the APK,
 * so even if WebView ever served a cached JS file, the app NEVER triggers a false update loop.
 */
export async function getInstalledAppVersion(): Promise<{
  versionCode: number;
  versionName: string;
}> {
  if (isNativeAndroidApp()) {
    try {
      const nativeInfo = await ApkUpdater.getAppVersion();
      if (nativeInfo && typeof nativeInfo.versionCode === 'number' && nativeInfo.versionCode > 0) {
        return {
          versionCode: Math.max(APP_VERSION_CODE, nativeInfo.versionCode),
          versionName: nativeInfo.versionName || APP_VERSION_NAME,
        };
      }
    } catch {
      // Older APK build without getAppVersion method -> fallback to JS constant
    }
  }
  return { versionCode: APP_VERSION_CODE, versionName: APP_VERSION_NAME };
}

export async function checkForAppUpdate(
  customServerUrl?: string,
  options?: { manual?: boolean }
): Promise<RemoteVersionInfo | null> {
  // On non-native web browsers / Chrome PWA, don't auto-pop an Android APK updater modal on launch
  if (!options?.manual && !isNativeAndroidApp()) {
    return null;
  }

  const installed = await getInstalledAppVersion();

  const candidates: string[] = [];
  if (customServerUrl?.trim()) {
    const base = customServerUrl.trim().replace(/\/+$/, '');
    candidates.push(
      base.endsWith('.json') || base.endsWith('/api/app-version')
        ? base
        : `${base}/api/app-version`
    );
  }
  candidates.push(...DEFAULT_UPDATE_ENDPOINTS);

  for (const endpoint of candidates) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const isPinggy = endpoint.includes('pinggy');
      const sep = endpoint.includes('?') ? '&' : '?';
      const bustUrl = `${endpoint}${sep}t=${Date.now()}`;

      const res = await fetch(bustUrl, {
        ...(isPinggy ? { headers: { 'X-Pinggy-No-Screen': '1' } } : {}),
        cache: 'no-store',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const rawText = (await res.text()).trim();
      if (!rawText || rawText.startsWith('<')) continue;

      const info = JSON.parse(rawText) as RemoteVersionInfo;
      if (info && typeof info.versionCode === 'number') {
        if (info.versionCode > installed.versionCode) {
          const origin = endpoint.startsWith('http')
            ? new URL(endpoint).origin
            : window.location.origin;
          const baseApkUrl = info.apkUrl.startsWith('http')
            ? info.apkUrl
            : `${origin}${info.apkUrl}`;
          const apkSep = baseApkUrl.includes('?') ? '&' : '?';
          return { ...info, apkUrl: `${baseApkUrl}${apkSep}v=${info.versionCode}` };
        }
        // First reachable authoritative source says we are up-to-date -> stop checking fallback endpoints
        return null;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function performAutoUpdate(
  info: RemoteVersionInfo,
  onProgress: (percent: number) => void
): Promise<AutoUpdateResult> {
  if (isNativeAndroidApp()) {
    const listener = await ApkUpdater.addListener('downloadProgress', (d) => {
      onProgress(d.percent);
    });
    try {
      const res = await ApkUpdater.downloadAndInstall({ apkUrl: info.apkUrl });
      return res || { ok: true };
    } finally {
      await listener.remove();
    }
  }

  window.location.href = info.apkUrl;
  return { ok: true };
}
