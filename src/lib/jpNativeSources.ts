/**
 * Pure Native Japanese Data Sources (ZERO English Pivot):
 *  1. Massif.la (30M+ real native Japanese sentences ranked for naturalness, CORS=*)
 *  2. Japanese Wiktionary API (ja.wiktionary.org 国語辞典 live fallback, CORS=*)
 *  3. Direct Myanmar <-> Japanese query bridge (my -> ja)
 *  4. Fast persistent localStorage direct ja->my meaning cache
 */

const DIRECT_MM_CACHE_KEY = 'kotobamm_direct_jamm_v2';
let memCache: Record<string, string> | null = null;
const massifPoolCache = new Map<string, string[]>();

function loadDirectCache(): Record<string, string> {
  if (memCache) return memCache;
  try {
    const raw = localStorage.getItem(DIRECT_MM_CACHE_KEY);
    memCache = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    memCache = {};
  }
  return memCache;
}

export function getCachedDirectMm(key: string): string {
  if (!key) return '';
  return loadDirectCache()[key] || '';
}

export function setCachedDirectMm(key: string, mm: string): void {
  if (!key || !mm.trim()) return;
  const cache = loadDirectCache();
  cache[key] = mm.trim();
  const keys = Object.keys(cache);
  if (keys.length > 4000) {
    for (const k of keys.slice(0, 600)) {
      delete cache[k];
    }
  }
  try {
    localStorage.setItem(DIRECT_MM_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function isCleanNativeJapaneseSentence(text: string): boolean {
  const s = text.trim();
  if (s.length < 10 || s.length > 96) return false;
  if (/https?:\/\/|www\.|【|】|★|☆|※|──|━━|<<<|>>>|\[\d+\]/i.test(s)) return false;
  // Reject sentences dominated by ASCII letters/digits
  const asciiCount = (s.match(/[A-Za-z0-9]/g) || []).length;
  if (asciiCount > s.length * 0.35) return false;
  // Require Japanese Hiragana/Katakana characters so it's genuine Japanese
  if (!/[\u3040-\u309F\u30A0-\u30FF]/.test(s)) return false;
  return true;
}

async function queryMassifRaw(term: string): Promise<string[]> {
  if (!term.trim()) return [];
  const cached = massifPoolCache.get(term);
  if (cached) return cached;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7500);
    const url = `https://massif.la/ja/search?q=${encodeURIComponent(term)}&fmt=json`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: Array<{ text?: string }> };
    const seen = new Set<string>();
    const clean: string[] = [];

    // Prefer sentences ending naturally in 。！？」 first, then other clean native sentences
    const rawList = (data.results || [])
      .map((r) => (r.text || '').replace(/\s+/g, '').trim())
      .filter(isCleanNativeJapaneseSentence);

    const naturalEnd = rawList.filter((s) => /[。！？？」]$/.test(s));
    const otherEnd = rawList.filter((s) => !/[。！？？」]$/.test(s));

    for (const s of [...naturalEnd, ...otherEnd]) {
      if (!seen.has(s)) {
        seen.add(s);
        clean.push(s);
      }
    }

    massifPoolCache.set(term, clean);
    return clean;
  } catch {
    return [];
  }
}

/**
 * Fetches authentic native Japanese sentences from Massif.la (30M real Japanese sentences).
 * Automatically merges kanji + kana pools when needed so every word gets 10+ natural examples!
 */
export async function fetchMassifExamples(
  kanji: string,
  kana?: string,
  excludeSet?: Set<string>,
  desiredCount = 12
): Promise<{ items: string[]; totalAvailable: number }> {
  const pool = [...(await queryMassifRaw(kanji))];
  if (pool.length < desiredCount + 5 && kana && kana !== kanji) {
    const kanaPool = await queryMassifRaw(kana);
    const seenPool = new Set(pool);
    for (const s of kanaPool) {
      if (!seenPool.has(s)) {
        seenPool.add(s);
        pool.push(s);
      }
    }
  }

  const filtered = pool.filter((s) => !excludeSet?.has(s));
  return {
    items: filtered.slice(0, desiredCount),
    totalAvailable: filtered.length,
  };
}

/**
 * Live Japanese-to-Japanese Dictionary (日本語ウィクショナリー) fallback when a rare word
 * has no offline defsJp stored in the database.
 */
export async function fetchLiveJpDefinitions(kanji: string, kana?: string): Promise<string[]> {
  const targets = kana && kana !== kanji ? [kanji, kana] : [kanji];
  for (const title of targets) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      const url = `https://ja.wiktionary.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(
        title
      )}&format=json&origin=*`;
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { extract?: string }> };
      };
      const page = Object.values(data.query?.pages || {})[0];
      const extract = page?.extract || '';
      if (!extract) continue;

      const lines = extract.split('\n').map((l) => l.trim());
      const defs: string[] = [];
      let inJaSection = true;
      let inMeaningSub = false;

      for (const line of lines) {
        if (!line) continue;
        if (/^==\s*[^=]/.test(line)) {
          inJaSection = line.includes('日本語');
          inMeaningSub = false;
          continue;
        }
        if (!inJaSection) continue;
        if (/^===\s*/.test(line)) {
          inMeaningSub = /(名詞|動詞|形容詞|形容動詞|副詞|感動詞|連体詞|接続詞|語義|意味)/.test(
            line
          );
          continue;
        }
        if (!inMeaningSub) continue;
        if (/^(発音|活用|類義語|対義語|関連語|翻訳|派生語|熟語|語源|表記)/.test(line)) {
          inMeaningSub = false;
          continue;
        }
        // Keep clean Japanese definition lines (strictly skip cross-reference stubs like 参照/漢字表記!)
        if (
          line.length >= 6 &&
          line.length <= 180 &&
          /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(line) &&
          !/^[（(]?(?:出典|例|用例|→|⇒)/.test(line) &&
          !/(?:参照|を見よ|の漢字表記|の別表記|の異体字|の仮名表記)[。.]?$/.test(line) &&
          !defs.includes(line)
        ) {
          defs.push(line.replace(/^\d+\.\s*/, ''));
          if (defs.length >= 6) break;
        }
      }

      if (defs.length > 0) return defs;
    } catch {
      // Try next candidate
    }
  }
  return [];
}

/**
 * Directly translates a Myanmar search query into Japanese candidate terms (my -> ja)
 * with ZERO English intermediate pivot!
 */
export async function translateBurmeseToJapaneseCandidates(mmQuery: string): Promise<string[]> {
  const q = mmQuery.trim();
  if (!q) return [];
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=my&tl=ja&dt=t&dt=at&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const cands = new Set<string>();

    const primary = Array.isArray(data?.[0])
      ? data[0]
          .map((seg: unknown[]) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim()
      : '';
    if (primary) cands.add(primary.replace(/[。、！？\s]+$/g, ''));

    // Also inspect alternative Japanese translations (dt=at)
    const altBlocks = data?.[5];
    if (Array.isArray(altBlocks)) {
      for (const blk of altBlocks) {
        const opts = blk?.[2];
        if (Array.isArray(opts)) {
          for (const opt of opts.slice(0, 4)) {
            if (typeof opt?.[0] === 'string' && opt[0].trim()) {
              cands.add(opt[0].trim().replace(/[。、！？\s]+$/g, ''));
            }
          }
        }
      }
    }

    // Add stripped する forms (e.g., 公表する -> 公表) so dictionary headword lookup hits directly
    const expanded = new Set<string>();
    for (const c of cands) {
      if (!c) continue;
      expanded.add(c);
      if (c.endsWith('する') && c.length >= 4) {
        expanded.add(c.slice(0, -2));
      }
      if (c.endsWith('します') && c.length >= 5) {
        expanded.add(c.slice(0, -3));
      }
    }

    return Array.from(expanded).slice(0, 6);
  } catch {
    return [];
  }
}
