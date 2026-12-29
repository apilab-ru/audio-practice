export interface CatalogGenre {
  key: string;
  label: string;
}

export interface CatalogSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  genres: readonly CatalogGenre[];
  durationMs: number;
  cueCount?: number;
  coverUrl?: string;
  coverStyle?: 'mountains' | 'circles' | 'lantern';
}

/** Format a song duration for the catalog and detail screens. */
export function formatSongDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');

  return `${minutes}:${seconds}`;
}
