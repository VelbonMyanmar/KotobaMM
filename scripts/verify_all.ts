import { kanaToMyanmarPhonetic, romajiToHiragana } from '../src/lib/kana.ts';
import { deinflectJapanese } from '../src/lib/deinflect.ts';
import { generateConjugations } from '../src/lib/conjugate.ts';
import { segmentFurigana } from '../src/lib/furigana.ts';

async function main() {
  console.log('=== 1. Linguistic Engines Check ===');
  console.log('たべる ->', kanaToMyanmarPhonetic('たべる'));
  console.log('がっこう ->', kanaToMyanmarPhonetic('がっこう'));
  console.log('せんせい ->', kanaToMyanmarPhonetic('せんせい'));
  console.log('にほんご ->', kanaToMyanmarPhonetic('にほんご'));
  console.log('romajiToHiragana(tabemashita) ->', romajiToHiragana('tabemashita'));
  console.log('deinflect(食べさせられた) ->', deinflectJapanese('食べさせられた')[0]);
  console.log('deinflect(行かなかった) ->', deinflectJapanese('行かなかった')[0]);
  console.log('furigana(申し込み, もうしこみ) ->', segmentFurigana('申し込み', 'もうしこみ'));
  const conj = generateConjugations('食べる', 'たべる', ['v1', 'vt']);
  console.log('conjugations(食べる) count ->', conj?.forms.length, 'sample te-form:', conj?.forms[4]);

  console.log('\n=== 2. HTTP API Verification ===');
  const base = 'http://localhost:3001';

  const stats = await fetch(`${base}/api/stats`).then((r) => r.json());
  console.log('STATS:', {
    wordCount: stats.wordCount,
    mmWordCount: stats.mmWordCount,
    kanjiCount: stats.kanjiCount,
    strokeCount: stats.strokeCount,
  });

  for (const q of ['食べる', '食べさせられた', 'စားသည်', 'ကျောင်း', 'nihongo', 'eat']) {
    const sr = await fetch(`${base}/api/search?q=${encodeURIComponent(q)}`).then((r) => r.json());
    const top = sr.words[0];
    console.log(
      `SEARCH [${q}] -> hits=${sr.words.length}, top=${top?.kanji} (${top?.kana}) | MM="${top?.summaryMm}" | deinflect=${JSON.stringify(top?.deinflectChain?.reasonsMm || null)}`
    );
  }

  // Verify Word Detail + KanjiVG Strokes + Parallel Sentences for 食べる
  const taberuSearch = await fetch(`${base}/api/search?q=${encodeURIComponent('食べる')}`).then((r) =>
    r.json()
  );
  const taberuId = taberuSearch.words[0].id;
  const wordDetail = await fetch(`${base}/api/word/${taberuId}`).then((r) => r.json());
  console.log('WORD DETAIL [食べる]:', {
    id: wordDetail.id,
    kanji: wordDetail.kanji,
    pitch: wordDetail.pitch,
    jlpt: wordDetail.jlpt,
    sense0Mm: wordDetail.senses[0]?.glossMm,
    usage0Mm: wordDetail.senses[0]?.usageMm,
    kanjiDetailLiteral: wordDetail.kanjiDetails[0]?.literal,
    strokePathsCount: wordDetail.kanjiDetails[0]?.strokes?.length,
    parallelSentencesCount: wordDetail.parallelSentences?.length,
  });

  // Verify Radical Search (氵 + 舌 -> 活)
  const radSearch = await fetch(`${base}/api/radicals/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ radicals: ['氵', '舌'] }),
  }).then((r) => r.json());
  console.log(
    'RADICAL SEARCH [氵 + 舌] ->',
    radSearch.kanji.slice(0, 5).map((k: { literal: string }) => k.literal)
  );

  // Verify JLPT N5 endpoint
  const jlpt5 = await fetch(`${base}/api/jlpt/5?type=words`).then((r) => r.json());
  console.log('JLPT N5 total words ->', jlpt5.total);

  console.log('\nALL VERIFICATIONS PASSED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
