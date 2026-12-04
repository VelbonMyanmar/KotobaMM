import { kanaToRomaji, kanaToMyanmarPhonetic } from './kana';

export interface ConjugatedForm {
  id: string;
  titleEn: string;
  titleJp: string;
  titleMm: string;
  affirmative: {
    kanji: string;
    kana: string;
    romaji: string;
    mmPhonetic: string;
  };
  negative?: {
    kanji: string;
    kana: string;
    romaji: string;
    mmPhonetic: string;
  };
}

function pack(kanji: string, kana: string) {
  return {
    kanji,
    kana,
    romaji: kanaToRomaji(kana),
    mmPhonetic: kanaToMyanmarPhonetic(kana),
  };
}

const GODAN_MAP: Record<
  string,
  { i: string; a: string; e: string; o: string; te: string; ta: string }
> = {
  う: { i: 'い', a: 'わ', e: 'え', o: 'おう', te: 'って', ta: 'った' },
  く: { i: 'き', a: 'か', e: 'け', o: 'こう', te: 'いて', ta: 'いた' },
  ぐ: { i: 'ぎ', a: 'が', e: 'げ', o: 'ごう', te: 'いで', ta: 'いだ' },
  す: { i: 'し', a: 'さ', e: 'せ', o: 'そう', te: 'して', ta: 'した' },
  つ: { i: 'ち', a: 'た', e: 'て', o: 'とう', te: 'って', ta: 'った' },
  ぬ: { i: 'に', a: 'な', e: 'ね', o: 'のう', te: 'んで', ta: 'んだ' },
  ぶ: { i: 'び', a: 'ば', e: 'べ', o: 'ぼう', te: 'んで', ta: 'んだ' },
  む: { i: 'み', a: 'ま', e: 'め', o: 'もう', te: 'んで', ta: 'んだ' },
  る: { i: 'り', a: 'ら', e: 'れ', o: 'ろう', te: 'って', ta: 'った' },
};

/**
 * Generates Takoboto-style complete conjugation tables for Japanese Verbs & Adjectives.
 */
export function generateConjugations(
  word: string,
  reading: string,
  posList: string[]
): { categoryLabel: string; forms: ConjugatedForm[] } | null {
  const posSet = new Set(posList);
  const k = word || reading;
  const r = reading || word;

  // 1. Ichidan Verb (一段動詞: v1, v1-s)
  if (posSet.has('v1') || posSet.has('v1-s')) {
    if (!k.endsWith('る') || !r.endsWith('る')) return null;
    const ks = k.slice(0, -1);
    const rs = r.slice(0, -1);
    return {
      categoryLabel: 'Ichidan Verb (一段動詞 • အုပ်စု-၂ ကြိယာ)',
      forms: [
        {
          id: 'plain',
          titleEn: 'Non-Past (Plain)',
          titleJp: '辞書形',
          titleMm: 'မူရင်းပုံစံ (ပစ္စုပ္ပန်/အနာဂတ်)',
          affirmative: pack(`${ks}る`, `${rs}る`),
          negative: pack(`${ks}ない`, `${rs}ない`),
        },
        {
          id: 'polite',
          titleEn: 'Non-Past (Polite)',
          titleJp: 'ます形',
          titleMm: 'ယဉ်ကျေးသောပုံစံ (ます)',
          affirmative: pack(`${ks}ます`, `${rs}ます`),
          negative: pack(`${ks}ません`, `${rs}ません`),
        },
        {
          id: 'past',
          titleEn: 'Past (Plain)',
          titleJp: 'た形',
          titleMm: 'အတိတ်ပုံစံ (た)',
          affirmative: pack(`${ks}た`, `${rs}た`),
          negative: pack(`${ks}なかった`, `${rs}なかった`),
        },
        {
          id: 'past_polite',
          titleEn: 'Past (Polite)',
          titleJp: 'ました形',
          titleMm: 'ယဉ်ကျေးသော အတိတ်ပုံစံ',
          affirmative: pack(`${ks}ました`, `${rs}ました`),
          negative: pack(`${ks}ませんでした`, `${rs}ませんでした`),
        },
        {
          id: 'te',
          titleEn: 'Te-form',
          titleJp: 'て形',
          titleMm: 'ဝါကျဆက် / တောင်းဆိုပုံစံ (て)',
          affirmative: pack(`${ks}て`, `${rs}て`),
          negative: pack(`${ks}なくて`, `${rs}なくて`),
        },
        {
          id: 'progressive',
          titleEn: 'Progressive / State',
          titleJp: 'ている形',
          titleMm: 'လုပ်ဆောင်နေဆဲပုံစံ (...နေသည်)',
          affirmative: pack(`${ks}ている`, `${rs}ている`),
          negative: pack(`${ks}ていない`, `${rs}ていない`),
        },
        {
          id: 'tai',
          titleEn: 'Desire (-tai)',
          titleJp: 'たい形',
          titleMm: 'ဆန္ဒပြုပုံစံ (...ချင်သည်)',
          affirmative: pack(`${ks}たい`, `${rs}たい`),
          negative: pack(`${ks}たくない`, `${rs}たくない`),
        },
        {
          id: 'potential',
          titleEn: 'Potential',
          titleJp: '可能形',
          titleMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)',
          affirmative: pack(`${ks}られる`, `${rs}られる`),
          negative: pack(`${ks}られない`, `${rs}られない`),
        },
        {
          id: 'passive',
          titleEn: 'Passive',
          titleJp: '受身形',
          titleMm: 'ခံရခြင်းပုံစံ (...ခံရသည်)',
          affirmative: pack(`${ks}られる`, `${rs}られる`),
          negative: pack(`${ks}られない`, `${rs}られない`),
        },
        {
          id: 'causative',
          titleEn: 'Causative',
          titleJp: '使役形',
          titleMm: 'စေခိုင်းခြင်းပုံစံ (...စေသည်)',
          affirmative: pack(`${ks}させる`, `${rs}させる`),
          negative: pack(`${ks}させない`, `${rs}させない`),
        },
        {
          id: 'causative_passive',
          titleEn: 'Causative-Passive',
          titleJp: '使役受身形',
          titleMm: 'အတင်းစေခိုင်းခံရခြင်းပုံစံ',
          affirmative: pack(`${ks}させられる`, `${rs}させられる`),
          negative: pack(`${ks}させられない`, `${rs}させられない`),
        },
        {
          id: 'ba',
          titleEn: 'Conditional (-eba)',
          titleJp: '仮定形 (ば)',
          titleMm: 'အကယ်၍ / လျှင် ပုံစံ (ば)',
          affirmative: pack(`${ks}れば`, `${rs}れば`),
          negative: pack(`${ks}なければ`, `${rs}なければ`),
        },
        {
          id: 'tara',
          titleEn: 'Conditional (-tara)',
          titleJp: 'たら形',
          titleMm: 'ပြီးလျှင် / ဆိုရင် ပုံစံ (たら)',
          affirmative: pack(`${ks}たら`, `${rs}たら`),
          negative: pack(`${ks}なかったら`, `${rs}なかったら`),
        },
        {
          id: 'volitional',
          titleEn: 'Volitional',
          titleJp: '意向形',
          titleMm: 'တိုက်တွန်းချက်ပုံစံ (...ကြစို့)',
          affirmative: pack(`${ks}よう`, `${rs}よう`),
          negative: pack(`${ks}まい`, `${rs}まい`),
        },
        {
          id: 'imperative',
          titleEn: 'Imperative / Prohibition',
          titleJp: '命令・禁止形',
          titleMm: 'အမိန့်ပေး / တားမြစ်ပုံစံ',
          affirmative: pack(`${ks}ろ`, `${rs}ろ`),
          negative: pack(`${ks}るな`, `${rs}るな`),
        },
      ],
    };
  }

  // 2. Kuru irregular (来る: vk)
  if (posSet.has('vk')) {
    const isKanjiForm = k.endsWith('来る');
    const kp = isKanjiForm ? k.slice(0, -2) : k.slice(0, -2);
    const rp = r.endsWith('くる') ? r.slice(0, -2) : '';
    const kKuru = isKanjiForm ? `${kp}来る` : `${kp}くる`;
    const kKi = isKanjiForm ? `${kp}来` : `${kp}き`;
    const kKo = isKanjiForm ? `${kp}来` : `${kp}こ`;
    return {
      categoryLabel: 'Irregular Verb (カ変動詞 • အုပ်စု-၃ ခြွင်းချက်ကြိယာ)',
      forms: [
        { id: 'plain', titleEn: 'Non-Past (Plain)', titleJp: '辞書形', titleMm: 'မူရင်းပုံစံ', affirmative: pack(kKuru, `${rp}くる`), negative: pack(`${kKo}ない`, `${rp}こない`) },
        { id: 'polite', titleEn: 'Non-Past (Polite)', titleJp: 'ます形', titleMm: 'ယဉ်ကျေးသောပုံစံ', affirmative: pack(`${kKi}ます`, `${rp}きます`), negative: pack(`${kKi}ません`, `${rp}きません`) },
        { id: 'past', titleEn: 'Past (Plain)', titleJp: 'た形', titleMm: 'အတိတ်ပုံစံ', affirmative: pack(`${kKi}た`, `${rp}きた`), negative: pack(`${kKo}なかった`, `${rp}こなかった`) },
        { id: 'past_polite', titleEn: 'Past (Polite)', titleJp: 'ました形', titleMm: 'ယဉ်ကျေးသော အတိတ်', affirmative: pack(`${kKi}ました`, `${rp}きました`), negative: pack(`${kKi}ませんでした`, `${rp}きませんでした`) },
        { id: 'te', titleEn: 'Te-form', titleJp: 'て形', titleMm: 'ဝါကျဆက်ပုံစံ', affirmative: pack(`${kKi}て`, `${rp}きて`), negative: pack(`${kKo}なくて`, `${rp}こなくて`) },
        { id: 'progressive', titleEn: 'Progressive', titleJp: 'ている形', titleMm: 'ရောက်ရှိနေဆဲပုံစံ', affirmative: pack(`${kKi}ている`, `${rp}きている`), negative: pack(`${kKi}ていない`, `${rp}きていない`) },
        { id: 'tai', titleEn: 'Desire (-tai)', titleJp: 'たい形', titleMm: '...လာချင်သည်', affirmative: pack(`${kKi}たい`, `${rp}きたい`), negative: pack(`${kKi}たくない`, `${rp}きたくない`) },
        { id: 'potential', titleEn: 'Potential', titleJp: '可能形', titleMm: 'လာနိုင်သည်', affirmative: pack(`${kKo}られる`, `${rp}こられる`), negative: pack(`${kKo}られない`, `${rp}こられない`) },
        { id: 'causative', titleEn: 'Causative', titleJp: '使役形', titleMm: 'လာစေသည်', affirmative: pack(`${kKo}させる`, `${rp}こさせる`), negative: pack(`${kKo}させない`, `${rp}こさせない`) },
        { id: 'ba', titleEn: 'Conditional (-eba)', titleJp: '仮定形', titleMm: 'လာလျှင်', affirmative: pack(`${kKuru.slice(0, -1)}れば`, `${rp}くれば`), negative: pack(`${kKo}なければ`, `${rp}こなければ`) },
        { id: 'volitional', titleEn: 'Volitional', titleJp: '意向形', titleMm: 'လာကြစို့', affirmative: pack(`${kKo}よう`, `${rp}こよう`) },
        { id: 'imperative', titleEn: 'Imperative', titleJp: '命令形', titleMm: 'အမိန့်ပေး / တားမြစ်ပုံစံ', affirmative: pack(`${kKo}い`, `${rp}こい`), negative: pack(`${kKuru}な`, `${rp}くるな`) },
      ],
    };
  }

  // 3. Suru Verb (する / Noun + する: vs, vs-i, vs-s)
  if (posSet.has('vs-i') || posSet.has('vs-s') || (posSet.has('vs') && !posList.some((p) => p.startsWith('v5')))) {
    const kBase = k.endsWith('する') ? k.slice(0, -2) : k;
    const rBase = r.endsWith('する') ? r.slice(0, -2) : r;
    return {
      categoryLabel: k.endsWith('する')
        ? 'Suru Verb (サ変動詞 • အုပ်စု-၃ ကြိယာ)'
        : 'Suru-Verb Noun (名詞＋する • する တွဲသုံးနိုင်သောနာမ်)',
      forms: [
        { id: 'plain', titleEn: 'Non-Past (Plain)', titleJp: '辞書形', titleMm: 'မူရင်းပုံစံ', affirmative: pack(`${kBase}する`, `${rBase}する`), negative: pack(`${kBase}しない`, `${rBase}しない`) },
        { id: 'polite', titleEn: 'Non-Past (Polite)', titleJp: 'ます形', titleMm: 'ယဉ်ကျေးသောပုံစံ', affirmative: pack(`${kBase}します`, `${rBase}します`), negative: pack(`${kBase}しません`, `${rBase}しません`) },
        { id: 'past', titleEn: 'Past (Plain)', titleJp: 'た形', titleMm: 'အတိတ်ပုံစံ', affirmative: pack(`${kBase}した`, `${rBase}した`), negative: pack(`${kBase}しなかった`, `${rBase}しなかった`) },
        { id: 'past_polite', titleEn: 'Past (Polite)', titleJp: 'ました形', titleMm: 'ယဉ်ကျေးသော အတိတ်', affirmative: pack(`${kBase}しました`, `${rBase}しました`), negative: pack(`${kBase}しませんでした`, `${rBase}しませんでした`) },
        { id: 'te', titleEn: 'Te-form', titleJp: 'て形', titleMm: 'ဝါကျဆက်ပုံစံ', affirmative: pack(`${kBase}して`, `${rBase}して`), negative: pack(`${kBase}しなくて`, `${rBase}しなくて`) },
        { id: 'progressive', titleEn: 'Progressive', titleJp: 'ている形', titleMm: 'လုပ်ဆောင်နေဆဲပုံစံ', affirmative: pack(`${kBase}している`, `${rBase}している`), negative: pack(`${kBase}していない`, `${rBase}していない`) },
        { id: 'tai', titleEn: 'Desire (-tai)', titleJp: 'たい形', titleMm: 'ဆန္ဒပြုပုံစံ (...ချင်သည်)', affirmative: pack(`${kBase}したい`, `${rBase}したい`), negative: pack(`${kBase}したくない`, `${rBase}したくない`) },
        { id: 'potential', titleEn: 'Potential', titleJp: '可能形', titleMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)', affirmative: pack(`${kBase}できる`, `${rBase}できる`), negative: pack(`${kBase}できない`, `${rBase}できない`) },
        { id: 'passive', titleEn: 'Passive', titleJp: '受身形', titleMm: 'ခံရခြင်းပုံစံ', affirmative: pack(`${kBase}される`, `${rBase}される`), negative: pack(`${kBase}されない`, `${rBase}されない`) },
        { id: 'causative', titleEn: 'Causative', titleJp: '使役形', titleMm: 'စေခိုင်းခြင်းပုံစံ', affirmative: pack(`${kBase}させる`, `${rBase}させる`), negative: pack(`${kBase}させない`, `${rBase}させない`) },
        { id: 'ba', titleEn: 'Conditional (-eba)', titleJp: '仮定形', titleMm: 'လျှင်/ပါက ပုံစံ', affirmative: pack(`${kBase}すれば`, `${rBase}すれば`), negative: pack(`${kBase}しなければ`, `${rBase}しなければ`) },
        { id: 'tara', titleEn: 'Conditional (-tara)', titleJp: 'たら形', titleMm: 'ပြီးလျှင်/ဆိုရင် ပုံစံ', affirmative: pack(`${kBase}したら`, `${rBase}したら`), negative: pack(`${kBase}しなかったら`, `${rBase}しなかったら`) },
        { id: 'volitional', titleEn: 'Volitional', titleJp: '意向形', titleMm: 'တိုက်တွန်းချက် (...ကြစို့)', affirmative: pack(`${kBase}しよう`, `${rBase}しよう`) },
        { id: 'imperative', titleEn: 'Imperative', titleJp: '命令形', titleMm: 'အမိန့်ပေး / တားမြစ်ပုံစံ', affirmative: pack(`${kBase}しろ`, `${rBase}しろ`), negative: pack(`${kBase}するな`, `${rBase}するな`) },
      ],
    };
  }

  // 4. Godan Verbs (五段動詞: v5*)
  const v5Pos = posList.find((p) => p.startsWith('v5'));
  if (v5Pos) {
    const lastKana = r.slice(-1);
    const g = GODAN_MAP[lastKana];
    if (!g) return null;
    const ks = k.slice(0, -1);
    const rs = r.slice(0, -1);

    // Special Iku exception (行く -> 行って / 行った) & Aru exception (ある -> ない)
    const isIku = v5Pos === 'v5k-s';
    const isAru = v5Pos === 'v5r-i';
    const teEnd = isIku ? 'って' : g.te;
    const taEnd = isIku ? 'った' : g.ta;
    const negKanji = isAru ? 'ない' : `${ks}${g.a}ない`;
    const negKana = isAru ? 'ない' : `${rs}${g.a}ない`;
    const negPastKanji = isAru ? 'なかった' : `${ks}${g.a}なかった`;
    const negPastKana = isAru ? 'なかった' : `${rs}${g.a}なかった`;

    return {
      categoryLabel: 'Godan Verb (五段動詞 • အုပ်စု-၁ ကြိယာ)',
      forms: [
        { id: 'plain', titleEn: 'Non-Past (Plain)', titleJp: '辞書形', titleMm: 'မူရင်းပုံစံ (ပစ္စုပ္ပန်/အနာဂတ်)', affirmative: pack(k, r), negative: pack(negKanji, negKana) },
        { id: 'polite', titleEn: 'Non-Past (Polite)', titleJp: 'ます形', titleMm: 'ယဉ်ကျေးသောပုံစံ (ます)', affirmative: pack(`${ks}${g.i}ます`, `${rs}${g.i}ます`), negative: pack(`${ks}${g.i}ません`, `${rs}${g.i}ません`) },
        { id: 'past', titleEn: 'Past (Plain)', titleJp: 'た形', titleMm: 'အတိတ်ပုံစံ (た)', affirmative: pack(`${ks}${taEnd}`, `${rs}${taEnd}`), negative: pack(negPastKanji, negPastKana) },
        { id: 'past_polite', titleEn: 'Past (Polite)', titleJp: 'ました形', titleMm: 'ယဉ်ကျေးသော အတိတ်ပုံစံ', affirmative: pack(`${ks}${g.i}ました`, `${rs}${g.i}ました`), negative: pack(`${ks}${g.i}ませんでした`, `${rs}${g.i}ませんでした`) },
        { id: 'te', titleEn: 'Te-form', titleJp: 'て形', titleMm: 'ဝါကျဆက် / တောင်းဆိုပုံစံ (て)', affirmative: pack(`${ks}${teEnd}`, `${rs}${teEnd}`), negative: pack(isAru ? 'なくて' : `${ks}${g.a}なくて`, isAru ? 'なくて' : `${rs}${g.a}なくて`) },
        { id: 'progressive', titleEn: 'Progressive / State', titleJp: 'ている形', titleMm: 'လုပ်ဆောင်နေဆဲပုံစံ (...နေသည်)', affirmative: pack(`${ks}${teEnd}いる`, `${rs}${teEnd}いる`), negative: pack(`${ks}${teEnd}いない`, `${rs}${teEnd}いない`) },
        { id: 'tai', titleEn: 'Desire (-tai)', titleJp: 'たい形', titleMm: 'ဆန္ဒပြုပုံစံ (...ချင်သည်)', affirmative: pack(`${ks}${g.i}たい`, `${rs}${g.i}たい`), negative: pack(`${ks}${g.i}たくない`, `${rs}${g.i}たくない`) },
        { id: 'potential', titleEn: 'Potential', titleJp: '可能形', titleMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)', affirmative: pack(`${ks}${g.e}る`, `${rs}${g.e}る`), negative: pack(`${ks}${g.e}ない`, `${rs}${g.e}ない`) },
        { id: 'passive', titleEn: 'Passive', titleJp: '受身形', titleMm: 'ခံရခြင်းပုံစံ (...ခံရသည်)', affirmative: pack(`${ks}${g.a}れる`, `${rs}${g.a}れる`), negative: pack(`${ks}${g.a}れない`, `${rs}${g.a}れない`) },
        { id: 'causative', titleEn: 'Causative', titleJp: '使役形', titleMm: 'စေခိုင်းခြင်းပုံစံ (...စေသည်)', affirmative: pack(`${ks}${g.a}せる`, `${rs}${g.a}せる`), negative: pack(`${ks}${g.a}せない`, `${rs}${g.a}せない`) },
        { id: 'ba', titleEn: 'Conditional (-eba)', titleJp: '仮定形 (ば)', titleMm: 'အကယ်၍ / လျှင် ပုံစံ (ば)', affirmative: pack(`${ks}${g.e}ば`, `${rs}${g.e}ば`), negative: pack(isAru ? 'なければ' : `${ks}${g.a}なければ`, isAru ? 'なければ' : `${rs}${g.a}なければ`) },
        { id: 'tara', titleEn: 'Conditional (-tara)', titleJp: 'たら形', titleMm: 'ပြီးလျှင် / ဆိုရင် ပုံစံ (たら)', affirmative: pack(`${ks}${taEnd}ら`, `${rs}${taEnd}ら`), negative: pack(`${negPastKanji}ら`, `${negPastKana}ら`) },
        { id: 'volitional', titleEn: 'Volitional', titleJp: '意向形', titleMm: 'တိုက်တွန်းချက်ပုံစံ (...ကြစို့)', affirmative: pack(`${ks}${g.o}`, `${rs}${g.o}`) },
        { id: 'imperative', titleEn: 'Imperative / Prohibition', titleJp: '命令・禁止形', titleMm: 'အမိန့်ပေး / တားမြစ်ပုံစံ', affirmative: pack(`${ks}${g.e}`, `${rs}${g.e}`), negative: pack(`${k}な`, `${r}な`) },
      ],
    };
  }

  // 5. i-Adjective (形容詞: adj-i, adj-ix)
  if (posSet.has('adj-i') || posSet.has('adj-ix')) {
    const isIi = posSet.has('adj-ix') || r === 'いい';
    const ks = isIi ? (k.endsWith('いい') ? `${k.slice(0, -2)}よ` : k.slice(0, -1)) : k.slice(0, -1);
    const rs = isIi ? `${r.slice(0, -2)}よ` : r.slice(0, -1);
    if (!k.endsWith('い') && !isIi) return null;

    return {
      categoryLabel: 'i-Adjective (い形容詞 • い နာမဝိသေသန)',
      forms: [
        { id: 'plain', titleEn: 'Non-Past (Plain)', titleJp: '基本形', titleMm: 'မူရင်းပုံစံ', affirmative: pack(k, r), negative: pack(`${ks}くない`, `${rs}くない`) },
        { id: 'polite', titleEn: 'Non-Past (Polite)', titleJp: '丁寧形', titleMm: 'ယဉ်ကျေးသောပုံစံ', affirmative: pack(`${k}です`, `${r}です`), negative: pack(`${ks}くないです`, `${rs}くないです`) },
        { id: 'past', titleEn: 'Past (Plain)', titleJp: '過去形', titleMm: 'အတိတ်ပုံစံ', affirmative: pack(`${ks}かった`, `${rs}かった`), negative: pack(`${ks}くなかった`, `${rs}くなかった`) },
        { id: 'past_polite', titleEn: 'Past (Polite)', titleJp: '過去丁寧形', titleMm: 'ယဉ်ကျေးသော အတိတ်', affirmative: pack(`${ks}かったです`, `${rs}かったです`), negative: pack(`${ks}くなかったです`, `${rs}くなかったです`) },
        { id: 'te', titleEn: 'Te-form', titleJp: 'て形', titleMm: 'ဝါကျဆက်ပုံစံ (...ပြီး)', affirmative: pack(`${ks}くて`, `${rs}くて`), negative: pack(`${ks}くなくて`, `${rs}くなくて`) },
        { id: 'adverb', titleEn: 'Adverbial', titleJp: '連用形 (〜く)', titleMm: 'ကြိယာဝိသေသနပုံစံ (...စွာ)', affirmative: pack(`${ks}く`, `${rs}く`) },
        { id: 'ba', titleEn: 'Conditional (-kereba)', titleJp: '仮定形', titleMm: 'လျှင်/ပါက ပုံစံ', affirmative: pack(`${ks}ければ`, `${rs}ければ`), negative: pack(`${ks}くなければ`, `${rs}くなければ`) },
        { id: 'sugiru', titleEn: 'Excessive (-sugiru)', titleJp: '〜すぎる', titleMm: 'အလွန်အကျွံ (...လွန်းသည်)', affirmative: pack(`${ks}すぎる`, `${rs}すぎる`), negative: pack(`${ks}すぎない`, `${rs}すぎない`) },
      ],
    };
  }

  // 6. na-Adjective (形容動詞: adj-na)
  if (posSet.has('adj-na')) {
    return {
      categoryLabel: 'na-Adjective (な形容詞 • な နာမဝိသေသန)',
      forms: [
        { id: 'attributive', titleEn: 'Before Noun (+na)', titleJp: '連体形', titleMm: 'နာမ်ရှေ့တွဲပုံစံ (＋な)', affirmative: pack(`${k}な`, `${r}な`) },
        { id: 'plain', titleEn: 'Non-Past (Plain)', titleJp: '終止形', titleMm: 'မူရင်းပုံစံ', affirmative: pack(`${k}だ`, `${r}だ`), negative: pack(`${k}じゃない`, `${r}じゃない`) },
        { id: 'polite', titleEn: 'Non-Past (Polite)', titleJp: '丁寧形', titleMm: 'ယဉ်ကျေးသောပုံစံ', affirmative: pack(`${k}です`, `${r}です`), negative: pack(`${k}じゃありません`, `${r}じゃありません`) },
        { id: 'past', titleEn: 'Past (Plain)', titleJp: '過去形', titleMm: 'အတိတ်ပုံစံ', affirmative: pack(`${k}だった`, `${r}だった`), negative: pack(`${k}じゃなかった`, `${r}じゃなかった`) },
        { id: 'past_polite', titleEn: 'Past (Polite)', titleJp: '過去丁寧形', titleMm: 'ယဉ်ကျေးသော အတိတ်', affirmative: pack(`${k}でした`, `${r}でした`), negative: pack(`${k}じゃありませんでした`, `${r}じゃありませんでした`) },
        { id: 'te', titleEn: 'Te-form', titleJp: 'て形', titleMm: 'ဝါကျဆက်ပုံစံ', affirmative: pack(`${k}で`, `${r}で`), negative: pack(`${k}じゃなくて`, `${r}じゃなくて`) },
        { id: 'adverb', titleEn: 'Adverbial (+ni)', titleJp: '連用形 (〜に)', titleMm: 'ကြိယာဝိသေသနပုံစံ (...စွာ)', affirmative: pack(`${k}に`, `${r}に`) },
        { id: 'nara', titleEn: 'Conditional (+nara)', titleJp: '仮定形', titleMm: 'ဆိုလျှင် ပုံစံ', affirmative: pack(`${k}なら`, `${r}なら`) },
      ],
    };
  }

  return null;
}
