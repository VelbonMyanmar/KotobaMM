import { registerPlugin } from '@capacitor/core';

export const APP_VERSION_CODE = 13;
export const APP_VERSION_NAME = '1.8.1';

export const GITHUB_REPO_URL = 'https://github.com/VelbonMyanmar/KotobaMM';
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

interface ApkUpdaterPluginInterface {
  downloadAndInstall(options: { apkUrl: string }): Promise<{ ok: boolean }>;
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

export async function checkForAppUpdate(
  customServerUrl?: string
): Promise<RemoteVersionInfo | null> {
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
      if (info && typeof info.versionCode === 'number' && info.versionCode > APP_VERSION_CODE) {
        const origin = endpoint.startsWith('http')
          ? new URL(endpoint).origin
          : window.location.origin;
        const fullApkUrl = info.apkUrl.startsWith('http')
          ? info.apkUrl
          : `${origin}${info.apkUrl}`;
        return { ...info, apkUrl: fullApkUrl };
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
): Promise<void> {
  if (isNativeAndroidApp()) {
    const listener = await ApkUpdater.addListener('downloadProgress', (d) => {
      onProgress(d.percent);
    });
    try {
      await ApkUpdater.downloadAndInstall({ apkUrl: info.apkUrl });
    } finally {
      await listener.remove();
    }
    return;
  }

  window.location.href = info.apkUrl;
}
