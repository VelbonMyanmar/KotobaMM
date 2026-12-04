import type { Express } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export function getLanUrls(port: number): string[] {
  const nets = os.networkInterfaces();
  const virtualPattern =
    /outline|tap|tun|vpn|wsl|vethernet|docker|virtual|vmware|vbox|hyper-v|loopback/i;
  const candidates: Array<{ ip: string; priority: number }> = [];

  for (const [name, list] of Object.entries(nets)) {
    if (virtualPattern.test(name)) continue;
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        if (iface.address.startsWith('10.0.85.') || iface.address.startsWith('169.254.')) {
          continue;
        }
        const priority = iface.address.startsWith('192.168.') ? 1 : 2;
        candidates.push({ ip: iface.address, priority });
      }
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.map((c) => `http://${c.ip}:${port}`);
}

export function registerMobileAndTtsRoutes(app: Express, rootDir: string, port: number) {
  const releasesDir = path.join(rootDir, 'releases');
  const apkFile = path.join(releasesDir, 'KotobaMM-Android-v1.0.0.apk');
  const iosZipFile = path.join(releasesDir, 'KotobaMM-iOS-Xcode-Project.zip');
  const versionJsonFile = path.join(releasesDir, 'version.json');
  let activePublicUrl: string | null = null;

  // Live OTA Auto-Update Manifest Endpoint (serves local APK when queried via local dev server)
  app.get('/api/app-version', (_req, res) => {
    if (fs.existsSync(versionJsonFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(versionJsonFile, 'utf-8'));
        res.json({
          ...data,
          apkUrl: fs.existsSync(apkFile) ? '/downloads/KotobaMM-Android.apk' : data.apkUrl,
        });
        return;
      } catch {
        // Fallback below
      }
    }
    res.json({
      versionCode: 7,
      versionName: '1.4.2',
      apkUrl: '/downloads/KotobaMM-Android.apk',
      releaseNotesMm: 'GitHub 24/7 Cloud Auto-Update စနစ် ချိတ်ဆက်ပြီးသော ဗားရှင်းသစ်။',
    });
  });

  // Japanese TTS Audio Proxy
  app.get('/api/tts', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 180);
      if (!q) {
        res.status(400).end();
        return;
      }
      const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ja&q=${encodeURIComponent(
        q
      )}`;
      const upstream = await fetch(ttsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 Chrome/124.0 Safari/537.36' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.status(502).end();
    }
  });

  app.get('/api/downloads-info', (_req, res) => {
    const apkExists = fs.existsSync(apkFile);
    const iosZipExists = fs.existsSync(iosZipFile);
    res.json({
      publicUrl: activePublicUrl,
      lanUrls: getLanUrls(port),
      androidApkReady: apkExists,
      androidApkSizeMb: apkExists
        ? Number((fs.statSync(apkFile).size / 1024 / 1024).toFixed(2))
        : null,
      iosProfileReady: true,
      iosSourceZipReady: iosZipExists,
      iosSourceZipSizeMb: iosZipExists
        ? Number((fs.statSync(iosZipFile).size / 1024 / 1024).toFixed(2))
        : null,
    });
  });

  app.get('/downloads/KotobaMM-Android.apk', (_req, res) => {
    if (!fs.existsSync(apkFile)) {
      res.status(404).send('Android APK not found.');
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="KotobaMM-Android-v1.3.apk"');
    res.sendFile(apkFile, { dotfiles: 'allow' });
  });

  app.get('/downloads/KotobaMM-iOS.mobileconfig', (req, res) => {
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const lan = getLanUrls(port)[0];
    const hostOrigin =
      activePublicUrl ||
      (req.headers.host && !req.headers.host.startsWith('localhost')
        ? `${proto}://${req.headers.host}`
        : lan || `http://localhost:${port}`);

    const iconPath = path.join(rootDir, 'public', 'apple-touch-icon.png');
    const iconBase64 = fs.existsSync(iconPath)
      ? fs.readFileSync(iconPath).toString('base64')
      : '';
    const clipUuid = crypto.randomUUID().toUpperCase();
    const profileUuid = crypto.randomUUID().toUpperCase();

    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>PayloadContent</key><array><dict>
    <key>FullScreen</key><true/>
    <key>IgnoreManifestScope</key><true/>
    <key>IsRemovable</key><true/>
    <key>Label</key><string>KotobaMM</string>
    <key>PayloadDisplayName</key><string>KotobaMM Dictionary</string>
    <key>PayloadIdentifier</key><string>com.kotobamm.dictionary.webclip.${clipUuid}</string>
    <key>PayloadType</key><string>com.apple.webClip.managed</string>
    <key>PayloadUUID</key><string>${clipUuid}</string>
    <key>PayloadVersion</key><integer>1</integer>
    <key>Precomposed</key><true/>
    <key>URL</key><string>${hostOrigin}/</string>${
      iconBase64 ? `<key>Icon</key><data>${iconBase64}</data>` : ''
    }
  </dict></array>
  <key>PayloadDisplayName</key><string>KotobaMM — Japan–Myanmar Dictionary</string>
  <key>PayloadIdentifier</key><string>com.kotobamm.dictionary.profile.${profileUuid}</string>
  <key>PayloadType</key><string>Configuration</string>
  <key>PayloadUUID</key><string>${profileUuid}</string>
  <key>PayloadVersion</key><integer>1</integer>
</dict></plist>`;

    res.setHeader('Content-Type', 'application/x-apple-aspen-config');
    res.setHeader('Content-Disposition', 'attachment; filename="KotobaMM-iOS.mobileconfig"');
    res.send(plist);
  });

  app.get('/downloads/KotobaMM-iOS-Xcode-Project.zip', (_req, res) => {
    if (!fs.existsSync(iosZipFile)) {
      res.status(404).send('iOS Xcode Project ZIP not found.');
      return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="KotobaMM-iOS-Xcode-Project.zip"');
    res.sendFile(iosZipFile, { dotfiles: 'allow' });
  });

  const startTunnel = () => {
    const keyPath = path.resolve(rootDir, '..', 'android-toolchain', 'tunnel_key');
    const args = [
      ...(fs.existsSync(keyPath) ? ['-i', keyPath] : []),
      '-T',
      '-p',
      '443',
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'ServerAliveInterval=30',
      `-R0:127.0.0.1:${port}`,
      'a.pinggy.io',
    ];
    try {
      const child = spawn('ssh', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const onChunk = (chunk: Buffer) => {
        const m = chunk
          .toString('utf-8')
          .match(/https:\/\/[a-z0-9-]+\.(?:run\.pinggy-free\.link|free\.pinggy\.net|a\.free\.pinggy\.link)/i);
        if (m && !activePublicUrl) {
          activePublicUrl = m[0];
          console.log(`Public HTTPS Download Tunnel Ready: ${activePublicUrl}`);
        }
      };
      child.stdout?.on('data', onChunk);
      child.stderr?.on('data', onChunk);
      child.on('exit', () => {
        activePublicUrl = null;
        setTimeout(startTunnel, 3000);
      });
      child.on('error', () => {});
    } catch {
      // Ignore
    }
  };

  return { startTunnel };
}
