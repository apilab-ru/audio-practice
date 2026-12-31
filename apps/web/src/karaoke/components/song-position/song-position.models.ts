export interface SongPositionProps {
  positionMs: number;
  durationMs: number;
  disabled: boolean;
}

export interface SongPositionEmits {
  seek: [positionMs: number];
}
