import React from 'react';
import { segmentFurigana } from '../lib/furigana';

interface FuriganaTextProps {
  word: string;
  reading: string;
  showFurigana: boolean;
  className?: string;
}

export const FuriganaText: React.FC<FuriganaTextProps> = ({
  word,
  reading,
  showFurigana,
  className = '',
}) => {
  if (!showFurigana || !reading || word === reading) {
    return <span className={`font-jp ${className}`}>{word || reading}</span>;
  }

  const segments = segmentFurigana(word, reading);
  return (
    <span className={`font-jp inline-flex flex-wrap items-baseline ${className}`}>
      {segments.map((seg, idx) =>
        seg.ruby ? (
          <ruby key={idx} className="mx-[0.5px]">
            {seg.base}
            <rt>{seg.ruby}</rt>
          </ruby>
        ) : (
          <span key={idx}>{seg.base}</span>
        )
      )}
    </span>
  );
};
