import type { SavedLesson } from '../../models/offline-lesson';

export interface OfflineRecordingProps {
  saved?: SavedLesson;
  busy: boolean;
  error: string;
  downloadable: boolean;
}

export interface OfflineRecordingEmits {
  save: [];
  remove: [];
}
