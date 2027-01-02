import type { WordResult } from '../../models/word-match';

export interface WordResultsProps {
  words: WordResult[];
  /** Whether each word of the phrase has a clip, in phrase order. */
  playable?: boolean[];
}

export interface WordResultsEmits {
  /** The learner selected a word. The number is its position in the phrase. */
  play: [position: number];
}
