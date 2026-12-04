import { registerPlugin } from '@capacitor/core';
import { isKanji, katakanaToHiragana } from './kana';

export interface RubySegment {
  base: string;
  ruby?: string;
}

interface NativeTtsPluginInterface {
  speak(options: { text: string; rate: number }): Promise<{ status: string }>;
}

const NativeTts = registerPlugin<NativeTtsPluginInterface>('NativeTts');

/**
 * Aligns Kanji + Kana reading into crisp Okurigana-aware Ruby segments.
 */
export function segmentFurigana(word: string, reading: string): RubySegment[] {
  if (!word || !reading || word === reading) {
    return [{ base: word || reading }];
  }
  const hasAnyKanji = Array.from(word).some(isKanji);
  if (!hasAnyKanji) {
    return [{ base: word }];
  }

  const wChars = Array.from(word);
  const rHira = katakanaToHiragana(reading);

  let prefixLen = 0;
  while (
    prefixLen < wChars.length &&
    prefixLen < reading.length &&
    !isKanji(wChars[prefixLen]) &&
    katakanaToHiragana(wChars[prefixLen]) === rHira[prefixLen]
  ) {
    prefixLen++;
  }

  let wEnd = wChars.length;
  let rEnd = reading.length;
  while (
    wEnd > prefixLen &&
    rEnd > prefixLen &&
    !isKanji(wChars[wEnd - 1]) &&
    katakanaToHiragana(wChars[wEnd - 1]) === rHira[rEnd - 1]
  ) {
    wEnd--;
    rEnd--;
  }

  const segments: RubySegment[] = [];
  if (prefixLen > 0) {
    segments.push({ base: wChars.slice(0, prefixLen).join('') });
  }

  const midWord = wChars.slice(prefixLen, wEnd).join('');
  const midRead = reading.slice(prefixLen, rEnd);

  if (midWord) {
    const midChars = Array.from(midWord);
    let splitDone = false;
    for (let i = 1; i < midChars.length - 1; i++) {
      if (!isKanji(midChars[i]) && isKanji(midChars[i - 1]) && isKanji(midChars[i + 1])) {
        const anchorHira = katakanaToHiragana(midChars[i]);
        const midReadHira = katakanaToHiragana(midRead);
        const pos = midReadHira.indexOf(anchorHira, 1);
        if (pos > 0 && pos < midRead.length - 1) {
          segments.push({ base: midChars.slice(0, i).join(''), ruby: midRead.slice(0, pos) });
          segments.push({ base: midChars[i] });
          segments.push({
            base: midChars.slice(i + 1).join(''),
            ruby: midRead.slice(pos + 1),
          });
          splitDone = true;
          break;
        }
      }
    }
    if (!splitDone) {
      segments.push({ base: midWord, ruby: midRead });
    }
  }

  if (wEnd < wChars.length) {
    segments.push({ base: wChars.slice(wEnd).join('') });
  }

  return segments;
}

let activeAudio: HTMLAudioElement | null = null;

function playCloudJapaneseTts(text: string, speed: number): void {
  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    const clean = text.slice(0, 180);
    // Try server proxy if hosted on HTTP server, else direct Google Japanese TTS stream
    const isCapacitor =
      window.location.protocol === 'capacitor:' ||
      (window.location.protocol === 'https:' && window.location.hostname === 'localhost');

    const url = isCapacitor
      ? `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ja&q=${encodeURIComponent(
          clean
        )}`
      : `/api/tts?q=${encodeURIComponent(clean)}`;

    const audio = new Audio(url);
    audio.playbackRate = Math.max(0.6, Math.min(1.4, speed));
    activeAudio = audio;
    audio.onerror = () => {
      // Secondary direct fallback if /api/tts is offline in PWA
      if (!url.startsWith('https://translate.googleapis.com')) {
        const direct = new Audio(
          `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ja&q=${encodeURIComponent(
            clean
          )}`
        );
        direct.playbackRate = Math.max(0.6, Math.min(1.4, speed));
        activeAudio = direct;
        void direct.play().catch(() => {});
      }
    };
    void audio.play().catch(() => {});
  } catch {
    // Ignore playback error
  }
}

/**
 * Multi-tier Japanese Pronunciation Engine:
 *  1) Native Android TextToSpeech Bridge (window.KotobaAndroidTTS) -> Offline native Android TTS!
 *  2) Web Speech API (Desktop Chrome/Edge, iOS Safari, Android Chrome) if ja-JP voice exists!
 *  3) HTML5 Audio Japanese TTS stream fallback (for Android devices missing offline Japanese voice data)!
 */
export function speakJapanese(text: string, speed = 0.9): void {
  if (typeof window === 'undefined' || !text.trim()) return;

  const isNativeCapacitor =
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

  // Tier 1: Official Capacitor Native Android TTS Plugin
  if (isNativeCapacitor) {
    void NativeTts.speak({ text, rate: speed })
      .then((res) => {
        if (res.status !== 'OK' && res.status !== 'QUEUED') {
          playCloudJapaneseTts(text, speed);
        }
      })
      .catch(() => {
        playCloudJapaneseTts(text, speed);
      });
    return;
  }

  // Tier 2: Browser Web Speech API (with voice verification)
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const jaVoice =
        voices.find((v) => v.lang === 'ja-JP' && v.name.includes('Google')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('ja'));

      // On Android WebView or browsers with zero Japanese voices, use HTML5 Audio stream
      if (voices.length > 0 && !jaVoice) {
        playCloudJapaneseTts(text, speed);
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      utter.rate = speed;
      if (jaVoice) utter.voice = jaVoice;
      utter.onerror = () => playCloudJapaneseTts(text, speed);
      window.speechSynthesis.speak(utter);
      return;
    } catch {
      // Fall through
    }
  }

  // Tier 3: HTML5 Audio Fallback
  playCloudJapaneseTts(text, speed);
}
