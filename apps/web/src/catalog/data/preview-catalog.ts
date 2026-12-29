import type { CatalogSong } from '../models/catalog-song';

export const previewCatalog: readonly CatalogSong[] = [
  {
    id: 'morning-train',
    title: 'Morning Train',
    artist: 'Mira Lane',
    album: 'Open Roads',
    genres: [{ key: 'indie-folk', label: 'Indie folk' }],
    durationMs: 204_000,
    cueCount: 28,
    coverStyle: 'mountains',
  },
  {
    id: 'paper-skies',
    title: 'Paper Skies',
    artist: 'North Window',
    album: 'Blue Hour',
    genres: [{ key: 'indie-pop', label: 'Indie pop' }],
    durationMs: 178_000,
    coverStyle: 'circles',
  },
  {
    id: 'little-lantern',
    title: 'Little Lantern',
    artist: 'June Harbor',
    album: 'After Dark',
    genres: [{ key: 'indie-folk', label: 'Indie folk' }],
    durationMs: 246_000,
    coverStyle: 'lantern',
  },
];
