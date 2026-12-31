import type { ApiSongDetail, ApiSubtitleCue } from '../../catalog/api/catalog-client';
import { fromApiSong, type CatalogSong } from '../../catalog/models/catalog-song';

export type LessonCue = ApiSubtitleCue;

export type OfflineLesson = Pick<
  ApiSongDetail,
  'songId' | 'title' | 'artist' | 'album' | 'genres' | 'durationMs' | 'cues'
>;

export interface SavedLesson {
  lesson: OfflineLesson;
  ready: boolean;
  audio?: Blob;
}

/** Present a saved lesson like a catalog song, including its cover address. */
export function fromSavedLesson(lesson: OfflineLesson): CatalogSong {
  const coverUrl = `/songs/${encodeURIComponent(lesson.songId)}/cover/`;

  return fromApiSong({ ...lesson, coverUrl });
}
