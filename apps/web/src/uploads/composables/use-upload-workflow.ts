import { computed, onBeforeUnmount, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import {
  createUpload,
  deleteUpload,
  getCurrentUser,
  getDraftAudio,
  getUpload,
  listUploads,
  saveSubtitleDraft,
  signInWithGoogle,
  signOut,
  submitSubtitles,
  updateUpload,
  withdrawUpload,
  UploadRequestError,
  type UploadDetail,
  type UploadMetadata,
} from '../api/uploads-client';
import { generateSubtitleDraft } from '../speech/generate-subtitle-draft';
import { rememberUpload, savePublishedUploads } from '../storage/device-saves';

interface UploadWorkflow {
  user: Ref<string | undefined>;
  upload: Ref<UploadDetail | undefined>;
  uploads: Ref<UploadDetail[]>;
  selectUpload: (item: UploadDetail) => Promise<void>;
  busy: Ref<boolean>;
  error: Ref<string>;
  connecting: Ref<boolean>;
  loadingRecordings: Ref<boolean>;
  canWithdraw: ComputedRef<boolean>;
  restore: () => Promise<void>;
  login: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  submitAudio: (data: FormData) => Promise<void>;
  correct: (metadata: UploadMetadata) => Promise<void>;
  submitSrt: (data: FormData) => Promise<void>;
  generateDraft: () => Promise<void>;
  generatingDraft: Ref<boolean>;
  withdraw: () => Promise<void>;
  remove: () => Promise<void>;
  refresh: () => Promise<void>;
  reset: () => void;
}

/** Manage a signed-in user's current upload and poll while the worker processes it. */
export function useUploadWorkflow(): UploadWorkflow {
  const user = ref<string>();
  const uploadId = ref<string>();
  const upload = ref<UploadDetail>();
  const uploads = ref<UploadDetail[]>([]);
  const generatingDraft = ref(false);
  let draftRequest: AbortController | undefined;
  onBeforeUnmount((): void => draftRequest?.abort());

  const busy = ref(false);
  const connecting = ref(true);
  const loadingRecordings = ref(false);
  const error = ref('');
  watch(upload, (item): void => {
    if (item) {
      savePublishedUploads([item]);
      const position = uploads.value.findIndex(({ uploadId }) => uploadId === item.uploadId);

      if (position < 0) {
        uploads.value.unshift(item);
      } else {
        uploads.value[position] = item;
      }
    }
  });

  const canWithdraw = computed(() => Boolean(upload.value && upload.value.status !== 'withdrawn'));

  /** Look up the browser-persisted upload ID for this account. */
  function storageKey(): string {
    return `audio-practice:upload:${user.value}`;
  }

  /** Read current server state for the active upload. */
  async function loadUpload(): Promise<void> {
    const id = uploadId.value;

    if (!id) return;

    try {
      upload.value = await getUpload(id);
    } catch (problem) {
      if (!(problem instanceof UploadRequestError) || problem.status !== 404) throw problem;

      reset();
    }
  }

  /** Keep status and error handling consistent across upload actions. */
  async function perform(action: () => Promise<void>): Promise<void> {
    if (busy.value) return;

    busy.value = true;
    error.value = '';

    try {
      await action();
    } catch (problem) {
      if (problem instanceof UploadRequestError && problem.status === 401) {
        user.value = undefined;
        uploads.value = [];
        upload.value = undefined;
        uploadId.value = undefined;
      }

      error.value =
        problem instanceof Error ? problem.message : 'The request could not be completed.';
    } finally {
      busy.value = false;
    }
  }

  /** Load the upload stored for the signed-in account. */
  async function loadStoredUpload(): Promise<void> {
    if (!user.value) return;

    loadingRecordings.value = true;

    try {
      uploads.value = await listUploads();
    } finally {
      loadingRecordings.value = false;
    }

    savePublishedUploads(uploads.value);
    uploadId.value = localStorage.getItem(storageKey()) ?? undefined;
    await loadUpload();
  }

  /** Restore the current user and upload on page entry. */
  async function restore(): Promise<void> {
    connecting.value = true;

    await perform(async (): Promise<void> => {
      user.value = await getCurrentUser();
      await loadStoredUpload();
    });
    connecting.value = false;
  }

  /** Clear the current upload from the view and local storage. */
  function reset(): void {
    localStorage.removeItem(storageKey());
    uploadId.value = undefined;
    upload.value = undefined;
    error.value = '';
  }

  onMounted((): void => {
    void restore();
  });

  watch([busy, upload, error], (_, __, onCleanup): void => {
    if (busy.value || error.value) return;

    if (upload.value?.status !== 'queued' && upload.value?.status !== 'processing') return;

    const timer = window.setTimeout((): void => {
      void perform(loadUpload);
    }, 1500);
    onCleanup((): void => window.clearTimeout(timer));
  });

  return {
    user,
    upload,
    uploads,
    busy,
    error,
    connecting,
    loadingRecordings,
    canWithdraw,
    restore,
    reset,
    selectUpload: (item: UploadDetail): Promise<void> =>
      perform(async (): Promise<void> => {
        upload.value = item;
        uploadId.value = item.uploadId;
        localStorage.setItem(storageKey(), item.uploadId);
        await loadUpload();
      }),
    login: (credential: string): Promise<void> =>
      perform(async (): Promise<void> => {
        user.value = await signInWithGoogle(credential);
        await loadStoredUpload();
      }),
    logout: (): Promise<void> =>
      perform(async (): Promise<void> => {
        await signOut();
        user.value = undefined;
        uploads.value = [];
        upload.value = undefined;
        uploadId.value = undefined;
      }),
    submitAudio: (data: FormData): Promise<void> =>
      perform(async (): Promise<void> => {
        const receipt = await createUpload(data);
        rememberUpload(receipt.uploadId);
        uploadId.value = receipt.uploadId;

        localStorage.setItem(storageKey(), receipt.uploadId);
        await loadUpload();
      }),
    correct: (metadata: UploadMetadata): Promise<void> =>
      perform(async (): Promise<void> => {
        if (uploadId.value) upload.value = await updateUpload(uploadId.value, metadata);
      }),
    submitSrt: (data: FormData): Promise<void> =>
      perform(async (): Promise<void> => {
        if (uploadId.value) upload.value = await submitSubtitles(uploadId.value, data);
      }),
    generatingDraft,
    generateDraft: (): Promise<void> =>
      perform(async (): Promise<void> => {
        const current = upload.value;

        if (!current?.durationMs || current.subtitleDraftStatus !== 'available') return;

        const request = new AbortController();
        draftRequest = request;
        generatingDraft.value = true;

        try {
          const audio = await getDraftAudio(current.uploadId, request.signal);
          const text = await generateSubtitleDraft(audio, current.durationMs, request.signal);
          upload.value = await saveSubtitleDraft(current.uploadId, text, request.signal);
        } finally {
          generatingDraft.value = false;
          draftRequest = undefined;
        }
      }),
    withdraw: (): Promise<void> =>
      perform(async (): Promise<void> => {
        if (uploadId.value) upload.value = await withdrawUpload(uploadId.value);
      }),
    remove: (): Promise<void> =>
      perform(async (): Promise<void> => {
        const id = uploadId.value;

        if (!id) return;

        await deleteUpload(id);
        uploads.value = uploads.value.filter((item): boolean => item.uploadId !== id);
        reset();
      }),
    refresh: (): Promise<void> => perform(loadUpload),
  };
}
