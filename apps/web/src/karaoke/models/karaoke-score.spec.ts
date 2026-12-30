import { describe, expect, it } from 'vitest';
import { matchWords } from '../../practice/models/word-match';
import { countWords, listHardWords } from './karaoke-score';

describe('karaoke score', () => {
  it('counts the words of the song and ignores extra words', () => {
    const words = matchWords('The morning train is waiting', 'OH THE MORNING BRAIN IS');

    expect(countWords(words)).toEqual({ total: 5, matched: 3, different: 1, missing: 1 });
  });

  it('groups repeated words and lists the most frequent misses first', () => {
    const words = [
      ...matchWords('Sleep, sandman', 'SLEEP'),
      ...matchWords('Sandman tonight', ''),
      ...matchWords('sleep tonight', 'SLEEP TONIGHT'),
    ];

    expect(listHardWords(words)).toEqual([
      { text: 'sandman', total: 2, matched: 0 },
      { text: 'tonight', total: 2, matched: 1 },
    ]);
  });
});
