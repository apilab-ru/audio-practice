import type { RouteLocationRaw } from 'vue-router';
import type { CatalogSong } from '../../models/catalog-song';

export type RowSong = Pick<CatalogSong, 'title' | 'artist' | 'coverUrl' | 'coverStyle'> & {
  durationMs?: number;
};

export interface SongRowProps {
  song: RowSong;
  to?: RouteLocationRaw;
  trailingDuration?: boolean;
}
