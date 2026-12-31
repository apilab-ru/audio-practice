import { describe, expect, it } from 'vitest';
import { fromSavedLesson, type OfflineLesson } from './offline-lesson';

const lesson: OfflineLesson = {
  songId: 'example',
  title: 'Example',
  artist: 'Audio Practice',
  album: null,
  genres: [],
  durationMs: 6000,
  cues: [],
};

describe('saved lesson cover', () => {
  it('has no address when the song has no cover', () => {
    expect(fromSavedLesson({ ...lesson, coverUrl: null }).coverUrl).toBeUndefined();
  });

  it('uses the saved copy when the song has a cover or an older lesson does not say', () => {
    const coverUrl = '/songs/example/cover/';

    expect(fromSavedLesson({ ...lesson, coverUrl }).coverUrl).toBe(`/api${coverUrl}`);
    expect(fromSavedLesson(lesson).coverUrl).toBe(`/api${coverUrl}`);
  });
});
