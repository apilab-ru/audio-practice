import type { ApiSongDetail, ApiSubtitleCue } from '../../catalog/api/catalog-client';
import { fromApiSong, type CatalogSong } from '../../catalog/models/catalog-song';

export type LessonCue = ApiSubtitleCue;

/** The clip ID of each word by cue ID. A word without a clip has null. */
export type WordClipIds = ApiSongDetail['wordClips'];

export type OfflineLesson = Pick<
  ApiSongDetail,
  'songId' | 'title' | 'artist' | 'album' | 'genres' | 'durationMs' | 'cues'
> & {
  /** Missing in lessons saved by earlier versions. */
  coverUrl?: string | null;
  /** Missing or empty until the server has made the clips. */
  wordClips?: WordClipIds;
};

export interface SavedLesson {
  lesson: OfflineLesson;
  ready: boolean;
  audio?: Blob;
}

/** Present a saved lesson like a catalog song, including its cover address. */
export function fromSavedLesson(lesson: OfflineLesson): CatalogSong {
  // A null address means that the song has no cover, so do not request one.
  const coverUrl =
    lesson.coverUrl === null ? null : `/songs/${encodeURIComponent(lesson.songId)}/cover/`;

  return fromApiSong({ ...lesson, coverUrl });
}
