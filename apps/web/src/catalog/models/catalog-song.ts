import type { ApiSongSummary } from '../api/catalog-client';

export interface CatalogGenre {
  key: string;
  label: string;
}

export type CoverStyle = 'mountains' | 'circles' | 'lantern';

export interface CatalogSong {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  genres: readonly CatalogGenre[];
  durationMs: number;
  cueCount?: number;
  coverUrl?: string;
  coverStyle?: CoverStyle;
}

/** Send API-relative cover paths through the API prefix. */
function resolveCoverUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;

  return url.startsWith('/songs/') ? `/api${url}` : url;
}

/** Adapt an API record to the catalog's presentation model. */
export function fromApiSong(song: ApiSongSummary): CatalogSong {
  return {
    id: song.songId,
    title: song.title,
    artist: song.artist,
    album: song.album,
    genres: song.genres,
    durationMs: song.durationMs,
    coverUrl: resolveCoverUrl(song.coverUrl),
  };
}

/** Format a song duration for the catalog and detail screens. */
export function formatSongDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');

  return `${minutes}:${seconds}`;
}
