import type { KaraokeLine } from '../../models/karaoke-score';

export interface KaraokeResultsProps {
  songId: string;
  lines: KaraokeLine[];
  uncheckedCount: number;
}
