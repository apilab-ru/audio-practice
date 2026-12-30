import { saveLesson } from '../../offline/api/offline-library';
import type { UploadDetail } from '../api/uploads-client';

const STORAGE_KEY = 'audio-practice:save-after-upload';

/** Read the uploads from this device that are not saved on it yet. */
function readUploads(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');

    return Array.isArray(stored) ? stored.map(String) : [];
  } catch {
    return [];
  }
}

/** Stop waiting for an upload. */
function forgetUpload(uploadId: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(readUploads().filter((id) => id !== uploadId)));
}

/** Save this upload on the device after it is published. */
export function rememberUpload(uploadId: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...readUploads(), uploadId]));
}

/** Check whether an upload from this device still needs a local copy. */
export function hasUploadsToSave(): boolean {
  return readUploads().length > 0;
}

/** Start saving the published uploads from this device. A failed save starts again on a later visit. */
export function savePublishedUploads(uploads: UploadDetail[]): void {
  const waiting = new Set(readUploads());

  for (const { uploadId, songId, status } of uploads.filter((item) => waiting.has(item.uploadId))) {
    if (status === 'published' && songId) {
      saveLesson(songId).then(
        (): void => forgetUpload(uploadId),
        (): undefined => undefined,
      );
    } else if (status === 'withdrawn' || status === 'failed') {
      forgetUpload(uploadId);
    }
  }
}
