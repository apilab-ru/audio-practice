export type IconName =
  | 'arrow-left'
  | 'audio-lines'
  | 'captions'
  | 'check'
  | 'chevron-down'
  | 'chevron-right'
  | 'download'
  | 'languages'
  | 'mic'
  | 'search'
  | 'upload-cloud';

export interface AppIconProps {
  name: IconName;
}
