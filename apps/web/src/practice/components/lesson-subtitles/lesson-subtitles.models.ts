import type { LessonCue } from '../../../offline/models/offline-lesson';

export interface LessonSubtitlesProps {
  songId: string;
  cues: LessonCue[];
  currentCueId?: string;
}
