export type SkeletonLayout =
  | 'list'
  | 'song'
  | 'panel'
  | 'lyrics'
  | 'editor'
  | 'line'
  | 'button'
  | 'cover';

export interface LoadingSkeletonProps {
  layout: SkeletonLayout;
  label?: string;
}
