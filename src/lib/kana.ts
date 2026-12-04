/**
 * Japanese Kana <-> Romaji & Phonological Kana -> Myanmar Phonetic Engine
 * Handles digraphs (拗音), geminate consonants (促音 っ/ッ), moraic nasal (撥音 ん/ン),
 * and long vowels (長音 ー, おう, えい, etc.) for natural Burmese pronunciation guides.
 */

export function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

export function hiraganaToKatakana(str: string): string {
  return str.replace(/[\u3041-\u3096]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 0x60)
  );
}

export function isMyanmar(text: string): boolean {
  return /[\u1000-\u109F\uAA60-\uAA7F]/.test(text);
}

export function isJapanese(text: string): boolean {
  return /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(text);
}

export function isKanji(ch: string): boolean {
  return /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF々]/.test(ch);
}

const GODAN_OKURIGANA_PREFIXES: Record<string, string[]> = {
  う: ['う', 'い', 'わ', 'え', 'お', 'っ'],
  く: ['く', 'き', 'か', 'け', 'こ', 'い', 'っ'],
  ぐ: ['ぐ', 'ぎ', 'が', 'げ', 'ご', 'い'],
  す: ['す', 'し', 'さ', 'せ', 'そ'],
  つ: ['つ', 'ち', 'た', 'て', 'と', 'っ'],
  ぬ: ['ぬ', 'に', 'な', 'ね', 'の', 'ん'],
  ぶ: ['ぶ', 'び', 'ば', 'べ', 'ぼ', 'ん'],
  む: ['む', 'み', 'ま', 'め', 'も', 'ん'],
  る: ['る', 'り', 'ら', 'れ', 'ろ', 'っ'],
};

/**
 * Produces exact surface prefixes so example sentence lookup NEVER matches unrelated words
 * (e.g. 公表 only matches 公表, never 公園; 高い only matches 高い/高く/高か/高け, never 高校).
 */
export function getWordSentencePatterns(kanji: string, posList: string[]): string[] {
  if (!kanji) return [];
  const lastChar = kanji.slice(-1);
  const isTrailingHiragana = /[\u3041-\u3096]/.test(lastChar);

  // All-kanji / katakana words (including suru-nouns like 公表, 勉強, 動員): match exact full word only!
  if (!isTrailingHiragana || kanji.length < 2) {
    return [kanji];
  }

  const base = kanji.slice(0, -1);
  // Ichidan verb (e.g. 食べる -> 食べ, 見る -> 見る/見ま/見な/見て/見た/見ら/見よ)
  if (posList.some((p) => p === 'v1' || p === 'v1-s')) {
    if (base.length >= 2) return [base];
    return ['る', 'ま', 'な', 'て', 'た', 'ら', 'さ', 'よ', 'ろ'].map((s) => base + s);
  }

  // Godan verb (e.g. 飲む -> 飲む/飲み/飲ま/飲め/飲も/飲ん)
  if (posList.some((p) => p.startsWith('v5'))) {
    const endings = GODAN_OKURIGANA_PREFIXES[lastChar];
    if (endings) return endings.map((e) => base + e);
  }

  // i-Adjective (e.g. 高い -> 高い/高く/高か/高け/高す)
  if (posList.some((p) => p === 'adj-i' || p === 'adj-ix') && lastChar === 'い') {
    return ['い', 'く', 'か', 'け', 'す', 'さ'].map((e) => base + e);
  }

  return [kanji];
}

export function isRomajiOnly(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && /^[a-zA-Z0-9\s\-'.,!?~]+$/.test(trimmed);
}

const DIGRAPH_ROMAJI: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  ぢゃ: 'ja', ぢゅ: 'ju', ぢょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  しぇ: 'she', ちぇ: 'che', じぇ: 'je',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  ゔぁ: 'va', ゔぃ: 'vi', ゔ: 'vu', ゔぇ: 've', ゔぉ: 'vo',
};

const MONO_ROMAJI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', ゐ: 'wi', ゑ: 'we', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ペ: 'pe', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゎ: 'wa',
};

/**
 * Splits kana text into phonological morae (each digraph counts as 1 mora).
 */
export function splitIntoMorae(kana: string): string[] {
  const hira = katakanaToHiragana(kana);
  const morae: string[] = [];
  let i = 0;
  while (i < hira.length) {
    const two = hira.slice(i, i + 2);
    if (two.length === 2 && DIGRAPH_ROMAJI[two]) {
      morae.push(kana.slice(i, i + 2));
      i += 2;
    } else {
      morae.push(kana[i]);
      i += 1;
    }
  }
  return morae;
}

/**
 * Converts Hiragana/Katakana string to clean Hepburn Romaji.
 */
export function kanaToRomaji(input: string): string {
  const hira = katakanaToHiragana(input);
  let result = '';
  let i = 0;

  while (i < hira.length) {
    const ch = hira[i];

    // Sokuon (っ) doubles next consonant
    if (ch === 'っ') {
      const nextTwo = hira.slice(i + 1, i + 3);
      const nextOne = hira[i + 1] || '';
      const nextRom = DIGRAPH_ROMAJI[nextTwo] || MONO_ROMAJI[nextOne] || '';
      if (nextRom.startsWith('ch')) {
        result += 't';
      } else if (nextRom.length > 0 && /^[bcdfghjklmnpqrstvwxyz]/.test(nextRom)) {
        result += nextRom[0];
      }
      i += 1;
      continue;
    }

    // Long vowel mark ー
    if (ch === 'ー') {
      const lastChar = result[result.length - 1];
      if (lastChar && 'aiueo'.includes(lastChar)) {
        result += lastChar;
      }
      i += 1;
      continue;
    }

    const two = hira.slice(i, i + 2);
    if (two.length === 2 && DIGRAPH_ROMAJI[two]) {
      result += DIGRAPH_ROMAJI[two];
      i += 2;
      continue;
    }

    if (ch === 'ん') {
      const nextOne = hira[i + 1] || '';
      const nextRom = MONO_ROMAJI[nextOne] || '';
      if (nextOne && ('aiueoy'.includes(nextRom[0]) || 'あいうえおやゆよ'.includes(nextOne))) {
        result += "n'";
      } else {
        result += 'n';
      }
      i += 1;
      continue;
    }

    if (MONO_ROMAJI[ch]) {
      result += MONO_ROMAJI[ch];
    } else {
      result += input[i];
    }
    i += 1;
  }

  return result;
}

const ROMAJI_TO_HIRA_RAW: Array<[string, string]> = [
  ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'],
  ['sha', 'しゃ'], ['shu', 'しゅ'], ['sho', 'しょ'],
  ['sya', 'しゃ'], ['syu', 'しゅ'], ['syo', 'しょ'],
  ['cha', 'ちゃ'], ['chu', 'ちゅ'], ['cho', 'ちょ'],
  ['tya', 'ちゃ'], ['tyu', 'ちゅ'], ['tyo', 'ちょ'],
  ['nya', 'にゃ'], ['nyu', 'にゅ'], ['nyo', 'にょ'],
  ['hya', 'ひゃ'], ['hyu', 'ひゅ'], ['hyo', 'ひょ'],
  ['mya', 'みゃ'], ['myu', 'みゅ'], ['myo', 'みょ'],
  ['rya', 'りゃ'], ['ryu', 'りゅ'], ['ryo', 'りょ'],
  ['gya', 'ぎゃ'], ['gyu', 'ぎゅ'], ['gyo', 'ぎょ'],
  ['jya', 'じゃ'], ['jyu', 'じゅ'], ['jyo', 'じょ'],
  ['zya', 'じゃ'], ['zyu', 'じゅ'], ['zyo', 'じょ'],
  ['bya', 'びゃ'], ['byu', 'びゅ'], ['byo', 'びょ'],
  ['pya', 'ぴゃ'], ['pyu', 'ぴゅ'], ['pyo', 'ぴょ'],
  ['tsu', 'つ'], ['shi', 'し'], ['chi', 'ち'],
  ['ja', 'じゃ'], ['ju', 'じゅ'], ['jo', 'じょ'],
  ['fu', 'ふ'], ['ji', 'じ'],
  ['ka', 'か'], ['ki', 'き'], ['ku', 'く'], ['ke', 'け'], ['ko', 'こ'],
  ['sa', 'さ'], ['si', 'し'], ['su', 'す'], ['se', 'せ'], ['so', 'そ'],
  ['ta', 'た'], ['ti', 'ち'], ['tu', 'つ'], ['te', 'て'], ['to', 'と'],
  ['na', 'な'], ['ni', 'に'], ['nu', 'ぬ'], ['ne', 'ね'], ['no', 'の'],
  ['ha', 'は'], ['hi', 'ひ'], ['hu', 'ふ'], ['he', 'へ'], ['ho', 'ほ'],
  ['ma', 'ま'], ['mi', 'み'], ['mu', 'む'], ['me', 'め'], ['mo', 'も'],
  ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'],
  ['ra', 'ら'], ['ri', 'り'], ['ru', 'る'], ['re', 'れ'], ['ro', 'ろ'],
  ['wa', 'わ'], ['wo', 'を'],
  ['ga', 'が'], ['gi', 'ぎ'], ['gu', 'ぐ'], ['ge', 'げ'], ['go', 'ご'],
  ['za', 'ざ'], ['zi', 'じ'], ['zu', 'ず'], ['ze', 'ぜ'], ['zo', 'ぞ'],
  ['da', 'だ'], ['di', 'ぢ'], ['du', 'づ'], ['de', 'で'], ['do', 'ど'],
  ['ba', 'ば'], ['bi', 'び'], ['bu', 'ぶ'], ['be', 'べ'], ['bo', 'ぼ'],
  ['pa', 'ぱ'], ['pi', 'ぴ'], ['pu', 'ぷ'], ['pe', 'ぺ'], ['po', 'ぽ'],
  ["n'", 'ん'], ['nn', 'ん'],
  ['a', 'あ'], ['i', 'い'], ['u', 'う'], ['e', 'え'], ['o', 'お'],
];

const ROMAJI_TO_HIRA_SORTED: Array<[string, string]> = [...ROMAJI_TO_HIRA_RAW].sort(
  (a, b) => b[0].length - a[0].length
);

/**
 * Converts Romaji search query into Hiragana (e.g. "taberu" -> "たべる", "gakkou" -> "がっこう").
 */
export function romajiToHiragana(input: string): string {
  const s = input.toLowerCase().trim();
  let out = '';
  let i = 0;

  while (i < s.length) {
    // Double consonants -> っ (except 'nn')
    if (
      i + 1 < s.length &&
      s[i] === s[i + 1] &&
      'bcdfghjklmpqrstvwxyz'.includes(s[i]) &&
      s[i] !== 'n'
    ) {
      out += 'っ';
      i += 1;
      continue;
    }
    if (s.slice(i, i + 3) === 'tch') {
      out += 'っ';
      i += 1;
      continue;
    }

    let matched = false;
    for (const [rom, hira] of ROMAJI_TO_HIRA_SORTED) {
      if (s.startsWith(rom, i)) {
        out += hira;
        i += rom.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // Standalone 'n' before consonant or end of word
    if (s[i] === 'n') {
      out += 'ん';
      i += 1;
      continue;
    }
    if (s[i] === '-') {
      out += 'ー';
      i += 1;
      continue;
    }

    out += s[i];
    i += 1;
  }

  return out;
}

/**
 * Phonological Syllable Map for Kana -> Myanmar Script (မြန်မာအသံထွက်)
 * Each entry has:
 *   base: short/normal mora rendering
 *   long: long vowel rendering (when followed by ー, or matching long vowel e.g. お+う, え+い)
 *   stop: closed syllable when followed by っ (促音)
 *   nasal: closed syllable when followed by ん (撥音)
 */
interface MmForms {
  base: string;
  long: string;
  stop: string;
  nasal: string;
}

function makeForms(
  consonant: string,
  vowel: 'a' | 'i' | 'u' | 'e' | 'o',
  tallAa = false
): MmForms {
  const aa = tallAa ? 'ါ' : 'ာ';
  const aas = tallAa ? 'ါး' : 'ား';
  switch (vowel) {
    case 'a':
      return {
        base: `${consonant}${aa}`,
        long: `${consonant}${aas}`,
        stop: `${consonant}တ်`,
        nasal: `${consonant}န်း`,
      };
    case 'i':
      return {
        base: `${consonant}ိ`,
        long: `${consonant}ီး`,
        stop: `${consonant}စ်`,
        nasal: `${consonant}င်း`,
      };
    case 'u':
      return {
        base: `${consonant}ု`,
        long: `${consonant}ူး`,
        stop: `${consonant}ွတ်`,
        nasal: `${consonant}ွန်း`,
      };
    case 'e':
      return {
        base: `${consonant}ဲ`,
        long: `${consonant}ေး`,
        stop: `${consonant}က်`,
        nasal: `${consonant}ဲန်`,
      };
    case 'o':
      return {
        base: `${consonant}ို`,
        long: `${consonant}ိုး`,
        stop: `${consonant}ော့တ်`,
        nasal: `${consonant}ွန်း`,
      };
  }
}

// Tall 'ါ' is used in Myanmar orthography after ခ, ဂ, င, ဒ, ပ, ဝ
const KANA_MM_TABLE: Record<string, MmForms & { v: 'a' | 'i' | 'u' | 'e' | 'o' }> = {
  // Vowels
  あ: { ...makeForms('အ', 'a'), v: 'a' },
  い: { ...makeForms('အ', 'i'), v: 'i' },
  う: { ...makeForms('အ', 'u'), v: 'u' },
  え: { ...makeForms('အ', 'e'), v: 'e' },
  お: { ...makeForms('အ', 'o'), v: 'o' },
  // K
  か: { ...makeForms('ခ', 'a', true), base: 'ကာ', long: 'ကား', stop: 'ကတ်', nasal: 'ကန်း', v: 'a' },
  き: { ...makeForms('က', 'i'), base: 'ခိ', long: 'ခီး', stop: 'ခစ်', nasal: 'ခင်း', v: 'i' },
  く: { ...makeForms('ခု', 'u'), base: 'ခု', long: 'ခူး', stop: 'ခွတ်', nasal: 'ခွန်း', v: 'u' },
  け: { ...makeForms('ခ', 'e', true), v: 'e' },
  こ: { ...makeForms('က', 'o'), base: 'ကို', long: 'ကိုး', stop: 'ကော့တ်', nasal: 'ကွန်း', v: 'o' },
  // S
  さ: { ...makeForms('ဆ', 'a'), v: 'a' },
  し: { ...makeForms('ရှ', 'i'), v: 'i' },
  す: { ...makeForms('စ', 'u'), v: 'u' },
  せ: { ...makeForms('ဆ', 'e'), v: 'e' },
  そ: { ...makeForms('ဆ', 'o'), v: 'o' },
  // T
  た: { ...makeForms('တ', 'a'), v: 'a' },
  ち: { ...makeForms('ချ', 'i'), v: 'i' },
  つ: { ...makeForms('ဆ', 'u'), base: 'စု', long: 'စူး', stop: 'စွတ်', nasal: 'စွန်း', v: 'u' },
  て: { ...makeForms('တ', 'e'), v: 'e' },
  と: { ...makeForms('တ', 'o'), v: 'o' },
  // N
  な: { ...makeForms('န', 'a'), v: 'a' },
  に: { ...makeForms('န', 'i'), v: 'i' },
  ぬ: { ...makeForms('န', 'u'), v: 'u' },
  ね: { ...makeForms('န', 'e'), v: 'e' },
  の: { ...makeForms('န', 'o'), v: 'o' },
  // H
  は: { ...makeForms('ဟ', 'a'), v: 'a' },
  ひ: { ...makeForms('ဟ', 'i'), v: 'i' },
  ふ: { ...makeForms('ဖ', 'u'), v: 'u' },
  へ: { ...makeForms('ဟ', 'e'), v: 'e' },
  ほ: { ...makeForms('ဟ', 'o'), v: 'o' },
  // M
  ま: { ...makeForms('မ', 'a'), v: 'a' },
  み: { ...makeForms('မ', 'i'), v: 'i' },
  む: { ...makeForms('မ', 'u'), v: 'u' },
  め: { ...makeForms('မ', 'e'), v: 'e' },
  も: { ...makeForms('မ', 'o'), v: 'o' },
  // Y
  や: { ...makeForms('ယ', 'a'), v: 'a' },
  ゆ: { ...makeForms('ယ', 'u'), v: 'u' },
  よ: { ...makeForms('ယ', 'o'), v: 'o' },
  // R
  ら: { ...makeForms('ရ', 'a'), v: 'a' },
  り: { ...makeForms('ရ', 'i'), v: 'i' },
  る: { ...makeForms('ရ', 'u'), v: 'u' },
  れ: { ...makeForms('ရ', 'e'), v: 'e' },
  ろ: { ...makeForms('ရ', 'o'), v: 'o' },
  // W
  わ: { ...makeForms('ဝ', 'a', true), v: 'a' },
  を: { ...makeForms('အ', 'o'), v: 'o' },
  // G
  が: { ...makeForms('ဂ', 'a', true), v: 'a' },
  ぎ: { ...makeForms('ဂ', 'i', true), v: 'i' },
  ぐ: { ...makeForms('ဂ', 'u', true), v: 'u' },
  げ: { ...makeForms('ဂ', 'e', true), v: 'e' },
  ご: { ...makeForms('ဂ', 'o', true), v: 'o' },
  // Z / J
  ざ: { ...makeForms('ဇ', 'a'), v: 'a' },
  じ: { ...makeForms('ဂျ', 'i', true), v: 'i' },
  ず: { ...makeForms('ဇ', 'u'), v: 'u' },
  ぜ: { ...makeForms('ဇ', 'e'), v: 'e' },
  ぞ: { ...makeForms('ဇ', 'o'), v: 'o' },
  // D
  だ: { ...makeForms('ဒ', 'a', true), v: 'a' },
  ぢ: { ...makeForms('ဂျ', 'i', true), v: 'i' },
  づ: { ...makeForms('ဇ', 'u'), v: 'u' },
  で: { ...makeForms('ဒ', 'e', true), v: 'e' },
  ど: { ...makeForms('ဒ', 'o', true), v: 'o' },
  // B
  ば: { ...makeForms('ဘ', 'a'), v: 'a' },
  び: { ...makeForms('ဘ', 'i'), v: 'i' },
  ぶ: { ...makeForms('ဘ', 'u'), v: 'u' },
  べ: { ...makeForms('ဘ', 'e'), v: 'e' },
  ぼ: { ...makeForms('ဘ', 'o'), v: 'o' },
  // P
  ぱ: { ...makeForms('ပ', 'a', true), v: 'a' },
  ぴ: { ...makeForms('ပ', 'i', true), v: 'i' },
  ぷ: { ...makeForms('ပ', 'u', true), v: 'u' },
  ぺ: { ...makeForms('ပ', 'e', true), v: 'e' },
  ぽ: { ...makeForms('ပ', 'o', true), v: 'o' },
  // Digraphs (拗音)
  きゃ: { ...makeForms('ကျ', 'a'), v: 'a' },
  きゅ: { ...makeForms('ကျ', 'u'), v: 'u' },
  きょ: { ...makeForms('ကျ', 'o'), v: 'o' },
  しゃ: { ...makeForms('ရှ', 'a'), v: 'a' },
  しゅ: { ...makeForms('ရှ', 'u'), v: 'u' },
  しょ: { ...makeForms('ရှ', 'o'), v: 'o' },
  ちゃ: { ...makeForms('ချ', 'a'), v: 'a' },
  ちゅ: { ...makeForms('ချ', 'u'), v: 'u' },
  ちょ: { ...makeForms('ချ', 'o'), v: 'o' },
  にゃ: { ...makeForms('ည', 'a'), v: 'a' },
  にゅ: { ...makeForms('ည', 'u'), v: 'u' },
  にょ: { ...makeForms('ည', 'o'), v: 'o' },
  ひゃ: { ...makeForms('ဟျ', 'a'), v: 'a' },
  ひゅ: { ...makeForms('ဟျ', 'u'), v: 'u' },
  ひょ: { ...makeForms('ဟျ', 'o'), v: 'o' },
  みゃ: { ...makeForms('မျ', 'a'), v: 'a' },
  みゅ: { ...makeForms('မျ', 'u'), v: 'u' },
  みょ: { ...makeForms('မျ', 'o'), v: 'o' },
  りゃ: { ...makeForms('ရျ', 'a'), v: 'a' },
  りゅ: { ...makeForms('ရျ', 'u'), v: 'u' },
  りょ: { ...makeForms('ရျ', 'o'), v: 'o' },
  ぎゃ: { ...makeForms('ဂျ', 'a', true), v: 'a' },
  ぎゅ: { ...makeForms('ဂျ', 'u', true), v: 'u' },
  ぎょ: { ...makeForms('ဂျ', 'o', true), v: 'o' },
  じゃ: { ...makeForms('ဂျ', 'a', true), v: 'a' },
  じゅ: { ...makeForms('ဂျ', 'u', true), v: 'u' },
  じょ: { ...makeForms('ဂျ', 'o', true), v: 'o' },
  びゃ: { ...makeForms('ဗျ', 'a'), v: 'a' },
  びゅ: { ...makeForms('ဗျ', 'u'), v: 'u' },
  びょ: { ...makeForms('ဗျ', 'o'), v: 'o' },
  ぴゃ: { ...makeForms('ပျ', 'a', true), v: 'a' },
  ぴゅ: { ...makeForms('ပျ', 'u', true), v: 'u' },
  ぴょ: { ...makeForms('ပျ', 'o', true), v: 'o' },
  // Foreign katakana digraphs
  てぃ: { ...makeForms('တ', 'i'), v: 'i' },
  でぃ: { ...makeForms('ဒ', 'i', true), v: 'i' },
  ふぁ: { ...makeForms('ဖ', 'a'), v: 'a' },
  ふぃ: { ...makeForms('ဖ', 'i'), v: 'i' },
  ふぇ: { ...makeForms('ဖ', 'e'), v: 'e' },
  ふぉ: { ...makeForms('ဖ', 'o'), v: 'o' },
  しぇ: { ...makeForms('ရှ', 'e'), v: 'e' },
  ちぇ: { ...makeForms('ချ', 'e'), v: 'e' },
  じぇ: { ...makeForms('ဂျ', 'e', true), v: 'e' },
  ゔぁ: { ...makeForms('ဗ', 'a'), v: 'a' },
  ゔぃ: { ...makeForms('ဗ', 'i'), v: 'i' },
  ゔ: { ...makeForms('ဗ', 'u'), v: 'u' },
  ゔぇ: { ...makeForms('ဗ', 'e'), v: 'e' },
  ゔぉ: { ...makeForms('ဗ', 'o'), v: 'o' },
};

/**
 * Converts Japanese Kana into natural Myanmar phonetic reading (မြန်မာအသံထွက်).
 * Examples:
 *  - たべる -> တာဘဲရု
 *  - がっこう -> ဂတ်ကိုး
 *  - せんせい -> ဆဲန်ဆေး
 *  - きょうと -> ကျိုးတို
 *  - にほんご -> နိဟွန်းဂို
 */
export function kanaToMyanmarPhonetic(kana: string): string {
  const hira = katakanaToHiragana(kana);
  const morae = splitIntoMorae(hira);
  const parts: string[] = [];

  let i = 0;
  while (i < morae.length) {
    const m = morae[i];
    const entry = KANA_MM_TABLE[m];
    const next = morae[i + 1] || '';

    if (!entry) {
      if (m === 'ん') {
        parts.push('အန်');
      } else if (m !== 'っ' && m !== 'ー') {
        parts.push(m);
      }
      i += 1;
      continue;
    }

    // Check long vowel combinations:
    //  1) followed by ー
    //  2) o-vowel followed by う or お (e.g. こう -> ကိုး, とお -> တိုး)
    //  3) e-vowel followed by い or え (e.g. せい -> ဆေး)
    //  4) a/i/u followed by identical vowel あ/い/う
    const isLong =
      next === 'ー' ||
      (entry.v === 'o' && (next === 'う' || next === 'お')) ||
      (entry.v === 'e' && (next === 'い' || next === 'え')) ||
      (entry.v === 'a' && next === 'あ') ||
      (entry.v === 'i' && next === 'い') ||
      (entry.v === 'u' && next === 'う');

    if (isLong) {
      // What if long vowel is ALSO followed by ん (e.g. こうえん)? Long takes 2 morae.
      parts.push(entry.long);
      i += 2;
      continue;
    }

    if (next === 'っ') {
      parts.push(entry.stop);
      i += 2;
      continue;
    }

    if (next === 'ん') {
      parts.push(entry.nasal);
      i += 2;
      continue;
    }

    parts.push(entry.base);
    i += 1;
  }

  return parts.join('');
}
