import type { components, operations } from '../../shared/api/schema';

export type ApiSongSummary = components['schemas']['SongSummary'];
export type ApiSongDetail = components['schemas']['SongDetail'];
export type ApiSubtitleCue = components['schemas']['SubtitleCue'];
export type ApiReleaseMetadata = components['schemas']['ReleaseMetadata'];
export type CatalogFilters = NonNullable<operations['listSongs']['parameters']['query']>;

const API_PREFIX = '/api';

/** Fetch the published catalog with the current search and filters. */
export async function listCatalogSongs(
  filters: CatalogFilters,
  signal: AbortSignal,
): Promise<ApiSongSummary[]> {
  const params = new URLSearchParams();

  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }

  const response = await fetch(`${API_PREFIX}/songs?${params}`, { signal });

  if (!response.ok) throw new Error('Could not load the catalog');

  return response.json();
}

/** Load the published lesson or return undefined if it is unavailable. */
export async function getCatalogSong(
  songId: string,
  signal: AbortSignal,
): Promise<ApiSongDetail | undefined> {
  const response = await fetch(`${API_PREFIX}/songs/${encodeURIComponent(songId)}`, { signal });

  if (response.status === 404) return undefined;

  if (!response.ok) throw new Error('Could not load the song');

  return response.json();
}
