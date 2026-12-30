import type { WordResult } from './word-match';

export interface PracticeAttempt {
  id: string;
  songId: string;
  cueId: string;
  mode: 'shadow';
  transcript: string;
  words: WordResult[];
  attemptedAt: string;
}

export interface PracticeProgress {
  cueId?: string;
  attempts: PracticeAttempt[];
}
