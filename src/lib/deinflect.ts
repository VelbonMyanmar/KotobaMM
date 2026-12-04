/**
 * Japanese Verb & Adjective De-inflection Engine (Takoboto / Yomitan style)
 * Given an inflected surface string (e.g. 食べさせられた, 行かなかった, 読んでいます),
 * produces candidate dictionary forms along with human-readable English & Myanmar labels.
 */

export interface DeinflectCandidate {
  term: string;
  reasons: string[];
  reasonsMm: string[];
}

interface Rule {
  from: string;
  to: string;
  label: string;
  labelMm: string;
}

const RULES: Rule[] = [
  // Polite endings
  { from: 'ませんでした', to: 'ます', label: 'Polite Past Negative', labelMm: 'ယဉ်ကျေးသော အတိတ်အငြင်း' },
  { from: 'ましょう', to: 'ます', label: 'Polite Volitional', labelMm: 'ယဉ်ကျေးသော တိုက်တွန်းချက် (ကြစို့)' },
  { from: 'ました', to: 'ます', label: 'Polite Past', labelMm: 'ယဉ်ကျေးသော အတိတ်' },
  { from: 'ません', to: 'ます', label: 'Polite Negative', labelMm: 'ယဉ်ကျေးသော အငြင်း' },

  // Masu stem -> dictionary
  { from: 'います', to: 'う', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'きます', to: 'く', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'ぎます', to: 'ぐ', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'します', to: 'す', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'ちます', to: 'つ', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'にます', to: 'ぬ', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'びます', to: 'ぶ', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'みます', to: 'む', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'ります', to: 'る', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },
  { from: 'ます', to: 'る', label: 'Polite (ます)', labelMm: 'ယဉ်ကျေးသောပုံစံ (ます)' },

  // Progressive / Te-iru & Te-ru
  { from: 'ています', to: 'て', label: 'Progressive Polite', labelMm: 'လုပ်ဆောင်နေဆဲ (ယဉ်ကျေး)' },
  { from: 'でいます', to: 'で', label: 'Progressive Polite', labelMm: 'လုပ်ဆောင်နေဆဲ (ယဉ်ကျေး)' },
  { from: 'ていた', to: 'て', label: 'Progressive Past', labelMm: 'လုပ်ဆောင်နေခဲ့သည်' },
  { from: 'でいた', to: 'で', label: 'Progressive Past', labelMm: 'လုပ်ဆောင်နေခဲ့သည်' },
  { from: 'ていない', to: 'て', label: 'Progressive Negative', labelMm: 'မလုပ်ဆောင်နေပါ' },
  { from: 'でいない', to: 'で', label: 'Progressive Negative', labelMm: 'မလုပ်ဆောင်နေပါ' },
  { from: 'ている', to: 'て', label: 'Progressive (ている)', labelMm: 'လုပ်ဆောင်နေဆဲ (ている)' },
  { from: 'でいる', to: 'で', label: 'Progressive (でいる)', labelMm: 'လုပ်ဆောင်နေဆဲ (でいる)' },
  { from: 'てる', to: 'て', label: 'Colloquial Progressive (てる)', labelMm: 'လုပ်ဆောင်နေဆဲ (စကားပြော)' },
  { from: 'でる', to: 'で', label: 'Colloquial Progressive (でる)', labelMm: 'လုပ်ဆောင်နေဆဲ (စကားပြော)' },
  { from: 'てた', to: 'て', label: 'Colloquial Prog. Past', labelMm: 'လုပ်ဆောင်နေခဲ့ (စကားပြော)' },
  { from: 'でた', to: 'で', label: 'Colloquial Prog. Past', labelMm: 'လုပ်ဆောင်နေခဲ့ (စကားပြော)' },
  { from: 'てください', to: 'て', label: 'Polite Request (てください)', labelMm: 'မေတ္တာရပ်ခံချက် (〜てください)' },
  { from: 'でください', to: 'で', label: 'Polite Request (でください)', labelMm: 'မေတ္တာရပ်ခံချက် (〜でください)' },
  { from: 'てしまう', to: 'て', label: 'Completion/Regret (てしまう)', labelMm: 'ပြီးဆုံး/နောင်တရပုံစံ (〜てしまう)' },
  { from: 'ちゃう', to: 'て', label: 'Casual Completion (ちゃう)', labelMm: 'စကားပြော ပြီးဆုံးပုံစံ (〜ちゃう)' },
  { from: 'じゃう', to: 'で', label: 'Casual Completion (じゃう)', labelMm: 'စကားပြော ပြီးဆုံးပုံစံ (〜じゃう)' },

  // i-Adjective inflections (must run early so なかった chains cleanly!)
  { from: 'くなかった', to: 'い', label: 'Past Negative', labelMm: 'အတိတ်အငြင်းပုံစံ' },
  { from: 'くない', to: 'い', label: 'Negative', labelMm: 'အငြင်းပုံစံ' },
  { from: 'かった', to: 'い', label: 'Past', labelMm: 'အတိတ်ပုံစံ' },
  { from: 'くて', to: 'い', label: 'Te-form', labelMm: 'ဝါကျဆက်ပုံစံ (くて)' },
  { from: 'ければ', to: 'い', label: 'Conditional (ければ)', labelMm: 'အကယ်၍/လျှင် ပုံစံ' },
  { from: 'すぎる', to: 'い', label: 'Excessive (すぎる)', labelMm: 'အလွန်အကျွံ (...လွန်းသည်)' },

  // Desire (-tai) -> masu-stem -> verb
  { from: 'たい', to: 'ます', label: 'Desire (〜たい)', labelMm: 'ဆန္ဒပြုပုံစံ (...ချင်သည်)' },

  // Causative-Passive & Passive & Causative
  { from: 'させられる', to: 'る', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'せられる', to: 'す', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'わされる', to: 'う', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'かされる', to: 'く', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'がされる', to: 'ぐ', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'たされる', to: 'つ', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'なされる', to: 'ぬ', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'ばされる', to: 'ぶ', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'まされる', to: 'む', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },
  { from: 'らされる', to: 'る', label: 'Causative-Passive', labelMm: 'အတင်းစေခိုင်းခံရခြင်း' },

  { from: 'させる', to: 'る', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'わせる', to: 'う', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'かせる', to: 'く', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'がせる', to: 'ぐ', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'させる', to: 'す', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'たせる', to: 'つ', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'なせる', to: 'ぬ', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'ばせる', to: 'ぶ', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'ませる', to: 'む', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },
  { from: 'らせる', to: 'る', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ (Causative)' },

  { from: 'られる', to: 'る', label: 'Potential / Passive', labelMm: 'လုပ်နိုင်စွမ်း / ခံရခြင်းပုံစံ' },
  { from: 'われる', to: 'う', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'かれる', to: 'く', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'がれる', to: 'ぐ', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'される', to: 'す', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'たれる', to: 'つ', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'なれる', to: 'ぬ', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'ばれる', to: 'ぶ', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'まれる', to: 'む', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },
  { from: 'られる', to: 'る', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ (Passive)' },

  // Godan Potential
  { from: 'える', to: 'う', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'ける', to: 'く', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'げる', to: 'ぐ', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'せる', to: 'す', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'てる', to: 'つ', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'ねる', to: 'ぬ', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'べる', to: 'ぶ', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'める', to: 'む', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },
  { from: 'れる', to: 'る', label: 'Potential / Ra-nuki', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ (...နိုင်သည်)' },

  // Negative (-nai / -nakatta / -naide)
  { from: 'なかった', to: 'ない', label: 'Past', labelMm: 'အတိတ်ပုံစံ' },
  { from: 'ないで', to: 'ない', label: 'Without doing (ないで)', labelMm: 'မလုပ်ဘဲ (ないで)' },
  { from: 'なければ', to: 'ない', label: 'Negative Conditional', labelMm: 'မလုပ်လျှင် (なければ)' },
  { from: 'なきゃ', to: 'ない', label: 'Must (なきゃ)', labelMm: 'လုပ်ရမည် (စကားပြော)' },
  { from: 'わない', to: 'う', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'かない', to: 'く', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'がない', to: 'ぐ', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'さない', to: 'す', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'たない', to: 'つ', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'なない', to: 'ぬ', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'ばない', to: 'ぶ', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'まない', to: 'む', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'らない', to: 'る', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },
  { from: 'ない', to: 'る', label: 'Negative (ない)', labelMm: 'အငြင်းပုံစံ (ない)' },

  // Conditional -tara
  { from: 'ったら', to: 'う', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'ったら', to: 'つ', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'ったら', to: 'る', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'いたら', to: 'く', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'いだら', to: 'ぐ', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'したら', to: 'す', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'んだら', to: 'ぬ', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'んだら', to: 'ぶ', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'んだら', to: 'む', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },
  { from: 'たら', to: 'る', label: 'Conditional (たら)', labelMm: 'လျှင်/ပြီးလျှင် (たら)' },

  // Past (-ta / -da) & Te-form (-te / -de)
  { from: '행った', to: '行く', label: 'Past', labelMm: 'အတိတ်ပုံစံ' },
  { from: '行った', to: '行く', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: '行って', to: '行く', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'いった', to: 'いく', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'いって', to: 'いく', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },

  { from: 'った', to: 'う', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'った', to: 'つ', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'った', to: 'る', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'いた', to: 'く', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'いだ', to: 'ぐ', label: 'Past (だ)', labelMm: 'အတိတ်ပုံစံ (だ)' },
  { from: 'した', to: 'す', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },
  { from: 'んだ', to: 'ぬ', label: 'Past (だ)', labelMm: 'အတိတ်ပုံစံ (だ)' },
  { from: 'んだ', to: 'ぶ', label: 'Past (だ)', labelMm: 'အတိတ်ပုံစံ (だ)' },
  { from: 'んだ', to: 'む', label: 'Past (だ)', labelMm: 'အတိတ်ပုံစံ (だ)' },
  { from: 'た', to: 'る', label: 'Past (た)', labelMm: 'အတိတ်ပုံစံ (た)' },

  { from: 'って', to: 'う', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'って', to: 'つ', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'って', to: 'る', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'いて', to: 'く', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'いで', to: 'ぐ', label: 'Te-form (で)', labelMm: 'ဝါကျဆက်ပုံစံ (で)' },
  { from: 'して', to: 'す', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },
  { from: 'んで', to: 'ぬ', label: 'Te-form (で)', labelMm: 'ဝါကျဆက်ပုံစံ (で)' },
  { from: 'んで', to: 'ぶ', label: 'Te-form (で)', labelMm: 'ဝါကျဆက်ပုံစံ (で)' },
  { from: 'んで', to: 'む', label: 'Te-form (で)', labelMm: 'ဝါကျဆက်ပုံစံ (で)' },
  { from: 'て', to: 'る', label: 'Te-form (て)', labelMm: 'ဝါကျဆက်ပုံစံ (て)' },

  // Conditional -eba
  { from: 'えば', to: 'う', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'けば', to: 'く', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'げば', to: 'ぐ', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'せば', to: 'す', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'てば', to: 'つ', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'ねば', to: 'ぬ', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'べば', to: 'ぶ', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'めば', to: 'む', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },
  { from: 'れば', to: 'る', label: 'Conditional (ば)', labelMm: 'လျှင်/ပါက (ば)' },

  // Volitional (-ou / -you)
  { from: 'よう', to: 'る', label: 'Volitional (よう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'おう', to: 'う', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'こう', to: 'く', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'ごう', to: 'ぐ', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'そう', to: 'す', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'とう', to: 'つ', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'のう', to: 'ぬ', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'ぼう', to: 'ぶ', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'もう', to: 'む', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },
  { from: 'ろう', to: 'る', label: 'Volitional (おう)', labelMm: 'တိုက်တွန်းချက် (...ကြစို့)' },

  // Imperative
  { from: 'ろ', to: 'る', label: 'Imperative', labelMm: 'အမိန့်ပေးပုံစံ' },

  // Adverbial i-adj (-ku)
  { from: 'く', to: 'い', label: 'Adverbial (〜く)', labelMm: 'ကြိယာဝိသေသနပုံစံ (〜く)' },
];

const IRREGULARS: Record<string, { term: string; label: string; labelMm: string }[]> = {
  しない: [{ term: 'する', label: 'Negative', labelMm: 'အငြင်းပုံစံ' }],
  しなかった: [{ term: 'する', label: 'Past Negative', labelMm: 'အတိတ်အငြင်း' }],
  した: [{ term: 'する', label: 'Past', labelMm: 'အတိတ်ပုံစံ' }],
  して: [{ term: 'する', label: 'Te-form', labelMm: 'ဝါကျဆက်ပုံစံ' }],
  します: [{ term: 'する', label: 'Polite', labelMm: 'ယဉ်ကျေးသောပုံစံ' }],
  しました: [{ term: 'する', label: 'Polite Past', labelMm: 'ယဉ်ကျေးသော အတိတ်' }],
  しません: [{ term: 'する', label: 'Polite Negative', labelMm: 'ယဉ်ကျေးသော အငြင်း' }],
  できる: [{ term: 'する', label: 'Potential', labelMm: 'လုပ်နိုင်စွမ်းပုံစံ' }],
  される: [{ term: 'する', label: 'Passive', labelMm: 'ခံရခြင်းပုံစံ' }],
  させる: [{ term: 'する', label: 'Causative', labelMm: 'စေခိုင်းခြင်းပုံစံ' }],
  しよう: [{ term: 'する', label: 'Volitional', labelMm: 'တိုက်တွန်းချက်' }],
  こない: [{ term: 'くる', label: 'Negative', labelMm: 'အငြင်းပုံစံ' }],
  来ない: [{ term: '来る', label: 'Negative', labelMm: 'အငြင်းပုံစံ' }],
  こなかった: [{ term: 'くる', label: 'Past Negative', labelMm: 'အတိတ်အငြင်း' }],
  来なかった: [{ term: '来る', label: 'Past Negative', labelMm: 'အတိတ်အငြင်း' }],
  きた: [{ term: 'くる', label: 'Past', labelMm: 'အတိတ်ပုံစံ' }],
  来た: [{ term: '来る', label: 'Past', labelMm: 'အတိတ်ပုံစံ' }],
  きて: [{ term: 'くる', label: 'Te-form', labelMm: 'ဝါကျဆက်ပုံစံ' }],
  来て: [{ term: '来る', label: 'Te-form', labelMm: 'ဝါကျဆက်ပုံစံ' }],
  きます: [{ term: 'くる', label: 'Polite', labelMm: 'ယဉ်ကျေးသောပုံစံ' }],
  来ます: [{ term: '来る', label: 'Polite', labelMm: 'ယဉ်ကျေးသောပုံစံ' }],
  きました: [{ term: 'くる', label: 'Polite Past', labelMm: 'ယဉ်ကျေးသော အတိတ်' }],
  来ました: [{ term: '来る', label: 'Polite Past', labelMm: 'ယဉ်ကျေးသော အတိတ်' }],
  よかった: [{ term: 'いい', label: 'Past', labelMm: 'အတိတ်ပုံစံ' }],
  よくない: [{ term: 'いい', label: 'Negative', labelMm: 'အငြင်းပုံစံ' }],
  よくなかった: [{ term: 'いい', label: 'Past Negative', labelMm: 'အတိတ်အငြင်း' }],
  なくて: [{ term: 'ない', label: 'Te-form', labelMm: 'ဝါကျဆက်ပုံစံ' }],
};

export function deinflectJapanese(surface: string): DeinflectCandidate[] {
  const trimmed = surface.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const seen = new Map<string, DeinflectCandidate>();

  // Check suffix irregulars (including Suru compound verbs like 勉強しました -> 勉強する)
  for (const [irrKey, entries] of Object.entries(IRREGULARS)) {
    if (trimmed === irrKey) {
      for (const e of entries) {
        seen.set(e.term, { term: e.term, reasons: [e.label], reasonsMm: [e.labelMm] });
      }
    } else if (trimmed.endsWith(irrKey) && irrKey.length >= 2) {
      const prefix = trimmed.slice(0, trimmed.length - irrKey.length);
      for (const e of entries) {
        if (e.term === 'する' || e.term === '来る') {
          const cand = prefix + e.term;
          seen.set(cand, { term: cand, reasons: [e.label], reasonsMm: [e.labelMm] });
        }
      }
    }
  }

  let queue: DeinflectCandidate[] = [{ term: trimmed, reasons: [], reasonsMm: [] }];

  for (let depth = 0; depth < 3; depth++) {
    const nextQueue: DeinflectCandidate[] = [];
    for (const item of queue) {
      for (const rule of RULES) {
        if (item.term.length > rule.from.length && item.term.endsWith(rule.from)) {
          const stem = item.term.slice(0, item.term.length - rule.from.length);
          const candidateTerm = stem + rule.to;
          if (candidateTerm === trimmed) continue;
          if (!seen.has(candidateTerm)) {
            const cand: DeinflectCandidate = {
              term: candidateTerm,
              reasons: [rule.label, ...item.reasons],
              reasonsMm: [rule.labelMm, ...item.reasonsMm],
            };
            seen.set(candidateTerm, cand);
            nextQueue.push(cand);
          }
        }
      }
    }
    queue = nextQueue;
    if (queue.length === 0) break;
  }

  return Array.from(seen.values()).slice(0, 12);
}
