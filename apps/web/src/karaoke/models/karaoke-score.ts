import { soundKey } from '../../practice/models/letter-match';
import type { WordResult, WordResultKind } from '../../practice/models/word-match';

export interface KaraokeLine {
  cueId: string;
  text: string;
  words: WordResult[];
}

export interface WordCounts {
  total: number;
  matched: number;
  different: number;
  missing: number;
}

export interface HardWord {
  text: string;
  total: number;
  matched: number;
}

/** Count the results for the words of the song. Extra words do not count. */
export function countWords(words: WordResult[]): WordCounts {
  const count = (kind: WordResultKind): number => words.filter((word) => word.kind === kind).length;
  const [matched, different, missing] = [count('match'), count('different'), count('missing')];

  return { total: matched + different + missing, matched, different, missing };
}

/** List the words that were not always matched, starting with the most frequent misses. */
export function listHardWords(words: WordResult[]): HardWord[] {
  const byKey = new Map<string, HardWord>();

  for (const { kind, expected } of words) {
    if (expected !== undefined) {
      const key = soundKey(expected);
      const word = byKey.get(key) ?? { text: expected.toLowerCase(), total: 0, matched: 0 };
      word.total++;

      if (kind === 'match') word.matched++;

      byKey.set(key, word);
    }
  }

  return [...byKey.values()]
    .filter(({ total, matched }) => matched < total)
    .sort((first, second) => second.total - second.matched - (first.total - first.matched));
}
