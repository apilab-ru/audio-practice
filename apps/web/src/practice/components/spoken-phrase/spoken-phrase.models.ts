import type { WordResult } from '../../models/word-match';

export interface SpokenPhraseProps {
  text: string;
  words: WordResult[];
}
