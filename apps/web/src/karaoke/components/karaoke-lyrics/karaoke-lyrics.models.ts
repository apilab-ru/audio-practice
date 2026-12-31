import type { LessonCue } from '../../../offline/models/offline-lesson';
import type { WordResult } from '../../../practice/models/word-match';

export type LinePlace = 'past' | 'active' | 'next' | 'later';

export interface KaraokeLyricsProps {
  cues: LessonCue[];
  words: Record<number, WordResult[]>;
  activeIndex: number;
}
