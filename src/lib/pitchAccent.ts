import { splitIntoMorae } from './kana';

export interface PitchPatternInfo {
  drop: number;
  morae: string[];
  heights: Array<'H' | 'L'>; // length = morae.length + 1 (last element is following particle e.g. が)
  typeJp: string;
  typeEn: string;
  typeMm: string;
}

/**
 * Computes Japanese pitch accent contour across morae + following particle.
 * Standard NHK / Kanjium numbering:
 *  - 0: Heiban (L H H H... + H particle)
 *  - 1: Atamadaka (H L L L... + L particle)
 *  - k (1 < k < n): Nakadaka (L H..H(k) L..L + L particle)
 *  - n (k === n, n > 1): Odaka (L H..H(n) + L particle)
 */
export function computePitchPattern(kana: string, drop: number): PitchPatternInfo {
  const morae = splitIntoMorae(kana);
  const n = morae.length;
  const heights: Array<'H' | 'L'> = [];

  if (n === 0) {
    return { drop, morae: [], heights: [], typeJp: '', typeEn: '', typeMm: '' };
  }

  if (drop === 0) {
    heights.push('L');
    for (let i = 1; i <= n; i++) heights.push('H');
    return {
      drop,
      morae,
      heights,
      typeJp: '平板',
      typeEn: 'Heiban',
      typeMm: 'အစနိမ့်-နောက်မြင့် (平板)',
    };
  }

  if (drop === 1) {
    heights.push('H');
    for (let i = 1; i <= n; i++) heights.push('L');
    return {
      drop,
      morae,
      heights,
      typeJp: '頭高',
      typeEn: 'Atamadaka',
      typeMm: 'အစမြင့်-နောက်နိမ့် (頭高)',
    };
  }

  // drop >= 2
  heights.push('L');
  for (let i = 1; i <= n; i++) {
    // Mora index is 1-based: mora 2..drop are H, anything after drop (including particle at n+1) is L
    if (i + 1 <= drop) {
      heights.push('H');
    } else {
      heights.push('L');
    }
  }

  if (drop === n) {
    return {
      drop,
      morae,
      heights,
      typeJp: '尾高',
      typeEn: 'Odaka',
      typeMm: 'အဆုံးမြင့်-နောက်ဆက်နိမ့် (尾高)',
    };
  }

  return {
    drop,
    morae,
    heights,
    typeJp: '中高',
    typeEn: 'Nakadaka',
    typeMm: 'အလယ်မြင့် (中高)',
  };
}
