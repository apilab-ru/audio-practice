import type { components } from '../../shared/api/schema';

export type UploadDetail = components['schemas']['UploadDetail'];
export type UploadReceipt = components['schemas']['UploadReceipt'];
export type UploadMetadata = components['schemas']['UploadMetadata'];
export type CurrentUser = components['schemas']['CurrentUser'];

const MUTATION_HEADER = { 'X-Audio-Practice': '1' };

export class UploadRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Send a same-origin upload request and surface the server's validation message. */
async function uploadResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { ...init.headers, ...MUTATION_HEADER },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => undefined);
    const detail = body?.detail;

    if (typeof detail === 'string') throw new UploadRequestError(response.status, detail);

    if (typeof detail?.message === 'string') {
      const prefix = typeof detail.cueNumber === 'number' ? `Cue ${detail.cueNumber}. ` : '';
      throw new UploadRequestError(response.status, prefix + detail.message);
    }

    throw new UploadRequestError(response.status, 'The request could not be completed.');
  }

  return response;
}

/** Send an upload request and read its JSON body. */
async function uploadRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await uploadResponse(path, init);

  if (response.status === 204) return undefined as T;

  return response.json();
}

/** Read the account associated with the browser's session cookie. */
export async function getCurrentUser(): Promise<string | undefined> {
  try {
    const account = await uploadRequest<CurrentUser>('/auth/me');

    return account.userId;
  } catch (error) {
    if (error instanceof UploadRequestError && error.status === 401) return undefined;

    throw error;
  }
}

/** Start an app session using the credential returned by Google. */
export async function signInWithGoogle(credential: string): Promise<string> {
  const account = await uploadRequest<CurrentUser>('/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });

  return account.userId;
}

/** End the current app session. */
export async function signOut(): Promise<void> {
  await uploadRequest<void>('/auth/logout', { method: 'POST' });
}

/** Submit the recording and sharing confirmation as multipart form data. */
export function createUpload(data: FormData): Promise<UploadReceipt> {
  return uploadRequest('/uploads', { method: 'POST', body: data });
}

/** List the signed-in user's uploads. */
export function listUploads(): Promise<UploadDetail[]> {
  return uploadRequest('/uploads');
}

/** Read the private upload state. */
export function getUpload(uploadId: string): Promise<UploadDetail> {
  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}`);
}

/** Submit corrected metadata for the same recording. */
export function updateUpload(uploadId: string, metadata: UploadMetadata): Promise<UploadDetail> {
  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}/metadata`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
}

/** Submit timed subtitles for the same recording. */
export function submitSubtitles(uploadId: string, data: FormData): Promise<UploadDetail> {
  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}/subtitles`, {
    method: 'PUT',
    body: data,
  });
}

/** Retrieve the private recording for local recognition. */
export async function getDraftAudio(uploadId: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await uploadResponse(`/uploads/${encodeURIComponent(uploadId)}/draft-audio`, {
    signal,
  });

  return response.arrayBuffer();
}

/** Save an SRT generated on the device without publishing the recording. */
export function saveSubtitleDraft(
  uploadId: string,
  text: string,
  signal: AbortSignal,
): Promise<UploadDetail> {
  const data = new FormData();
  data.set('file', new Blob([text], { type: 'application/x-subrip' }), 'subtitle-draft.srt');

  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}/subtitle-draft`, {
    method: 'PUT',
    body: data,
    signal,
  });
}

/** Read the SRT text of the upload owner's subtitle draft. */
export async function getSubtitleDraft(uploadId: string): Promise<string> {
  const response = await uploadResponse(`/uploads/${encodeURIComponent(uploadId)}/subtitle-draft`);

  return response.text();
}

/** Get the same-origin download URL for the upload owner's subtitle draft. */
export function subtitleDraftUrl(uploadId: string): string {
  return `/api/uploads/${encodeURIComponent(uploadId)}/subtitle-draft`;
}

/** Cancel or withdraw an upload owned by the user. */
export function withdrawUpload(uploadId: string): Promise<UploadDetail> {
  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' });
}

/** Permanently delete a withdrawn upload and its audio file. */
export function deleteUpload(uploadId: string): Promise<void> {
  return uploadRequest(`/uploads/${encodeURIComponent(uploadId)}/record`, { method: 'DELETE' });
}

/** Get the owner's cover URL, which changes with the details used to find it. */
export function uploadCoverUrl({ uploadId, metadata, enrichment }: UploadDetail): string {
  const details = new URLSearchParams({
    artist: metadata.artist,
    album: metadata.album ?? '',
    release: String(enrichment?.releaseId ?? ''),
  });

  return `/api/uploads/${encodeURIComponent(uploadId)}/cover?${details}`;
}
