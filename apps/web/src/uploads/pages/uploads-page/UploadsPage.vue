<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ReleaseInformation } from '../../../catalog/components/release-information';
import { SongCover } from '../../../catalog/components/song-cover';
import { SongRow } from '../../../catalog/components/song-row';
import { formatSongDuration } from '../../../catalog/models/catalog-song';
import { AppIcon } from '../../../shared/components/app-icon';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { uploadCoverUrl, type UploadDetail } from '../../api/uploads-client';
import { GoogleSignIn } from '../../components/google-sign-in';
import { SubtitleDraftEditor } from '../../components/subtitle-draft-editor';
import { useUploadWorkflow } from '../../composables/use-upload-workflow';

const {
  user,
  upload,
  uploads,
  selectUpload,
  busy,
  connecting,
  loadingRecordings,
  error,
  canWithdraw,
  restore,
  login,
  logout,
  submitAudio,
  correct,
  submitSrt,
  generateDraft,
  withdraw,
  remove,
  refresh,
  reset,
} = useUploadWorkflow();

const router = useRouter();
const editing = ref(false);
const selectedFileName = ref('');
const audioInput = ref<HTMLInputElement>();
const needsDetails = computed(
  () =>
    upload.value?.status === 'needs_metadata' ||
    (editing.value && upload.value?.status === 'needs_subtitles'),
);

// Saved details start another search, and another recording has its own details.
watch(
  () => [upload.value?.uploadId, upload.value?.status],
  (): void => {
    editing.value = false;
  },
);

watch(upload, (item): void => {
  if (!item) selectedFileName.value = '';
});

/** Present an upload like a catalog song. */
function uploadRow(item: UploadDetail): {
  title: string;
  artist: string;
  durationMs?: number;
  coverUrl: string;
} {
  return {
    title: item.metadata.title || 'Untitled recording',
    artist: item.metadata.artist,
    durationMs: item.durationMs ?? undefined,
    coverUrl: uploadCoverUrl(item),
  };
}

/** Update the displayed filename when the user chooses an audio file. */
function updateSelectedFile(event: Event): void {
  const input = event.currentTarget as HTMLInputElement;
  selectedFileName.value = input.files?.[0]?.name ?? '';
}

/** Attach a dropped audio file to the hidden file input. */
function dropAudioFile(event: DragEvent): void {
  const file = event.dataTransfer?.files?.[0];

  if (!file || !audioInput.value) return;

  const transfer = new DataTransfer();
  transfer.items.add(file);
  audioInput.value.files = transfer.files;
  selectedFileName.value = file.name;
}

/** Submit the chosen audio file and permissions. */
function uploadAudio(event: SubmitEvent): void {
  const data = new FormData(event.currentTarget as HTMLFormElement);
  data.set('sharing_confirmed', 'true');
  void submitAudio(data);
}

/** Submit edited fields for the existing upload. */
function correctMetadata(event: SubmitEvent): void {
  const data = new FormData(event.currentTarget as HTMLFormElement);
  void correct({
    title: String(data.get('title') ?? ''),
    artist: String(data.get('artist') ?? ''),
    album: String(data.get('album') ?? ''),
  });
}

/** On desktop, open the published song inside the Downloads split view. */
function openCatalogEntry(event: MouseEvent, songId: string): void {
  if (!window.matchMedia('(min-width: 900px)').matches) return;

  event.preventDefault();
  void router.push({ name: 'downloads', query: { song: songId } });
}

/** Delete the withdrawn recording after the owner confirms. */
function deleteRecording(): void {
  if (window.confirm('Delete this recording permanently? This cannot be undone.')) void remove();
}

/** Submit the selected SRT file. */
function uploadSrt(event: SubmitEvent): void {
  void submitSrt(new FormData(event.currentTarget as HTMLFormElement));
}
</script>

<template>
  <main class="practice-page uploads-page">
    <header class="uploads-header">
      <div class="uploads-header-row">
        <h1>Uploads</h1>
        <button v-if="user" class="uploads-sign-out" type="button" :disabled="busy" @click="logout">
          Sign out
        </button>
      </div>
      <button
        v-if="user && upload"
        class="practice-button upload-another-desktop"
        type="button"
        :disabled="busy"
        @click="reset"
      >
        <span aria-hidden="true">+</span>
        <span>Upload another recording</span>
      </button>
    </header>

    <div class="uploads-main-column">
      <p v-if="error" class="upload-error" role="alert">{{ error }}</p>
      <section v-if="connecting" class="practice-panel uploads-panel">
        <LoadingSkeleton class="uploads-panel-skeleton" layout="panel" label="Checking sign-in…" />
      </section>
      <section v-else-if="!user" class="practice-panel uploads-panel">
        <h2>Sign in to upload</h2>
        <GoogleSignIn @credential="login" />
        <button
          v-if="error"
          class="practice-button"
          type="button"
          :disabled="busy"
          @click="restore"
        >
          Check session
        </button>
      </section>

      <section v-else-if="!upload" class="practice-panel uploads-panel">
        <h2>Upload a recording</h2>
        <form class="uploads-form" @submit.prevent="uploadAudio">
          <div class="upload-field">
            <span class="upload-field-label">Audio file</span>
            <label class="upload-dropzone" @dragover.prevent @drop.prevent="dropAudioFile">
              <span class="upload-dropzone-icon" aria-hidden="true">
                <AppIcon class="upload-icon-mobile" name="audio-lines" />
                <AppIcon class="upload-icon-desktop" name="upload-cloud" />
              </span>
              <span class="upload-dropzone-copy">
                <strong class="upload-dropzone-mobile-title">Choose file</strong>
                <strong class="upload-dropzone-desktop-title">
                  Drop an audio file here or
                  <span class="upload-dropzone-link">choose file</span>
                </strong>
                <span>{{ selectedFileName || 'No file chosen' }}</span>
              </span>
              <input
                ref="audioInput"
                aria-label="Audio file"
                class="upload-file-input"
                name="file"
                type="file"
                accept=".mp3,.wav,.aac,.m4a,.flac,.ogg"
                required
                @change="updateSelectedFile"
              />
            </label>
          </div>
          <label class="upload-permission">
            <input name="sharing_confirmed" type="checkbox" checked required />
            <span>
              I have permission to share this recording and its subtitles publicly and for offline
              download.
            </span>
          </label>
          <button
            class="practice-button practice-button-primary upload-primary-action upload-submit-button"
            :disabled="busy"
            type="submit"
          >
            Upload recording
          </button>
        </form>
      </section>

      <template v-else>
        <section class="practice-panel uploads-panel">
          <div class="upload-identity">
            <SongCover class="upload-cover" :cover-url="uploadCoverUrl(upload)" />
            <div class="upload-identity-copy">
              <h2>{{ upload.metadata.title || 'Current recording' }}</h2>
              <p v-if="upload.metadata.artist" class="upload-artist">
                {{ upload.metadata.artist }}
                <span v-if="upload.durationMs" class="upload-duration-desktop">
                  · {{ formatSongDuration(upload.durationMs) }}
                </span>
              </p>
              <p v-if="upload.status === 'published'" class="upload-published-badge" role="status">
                <span class="upload-published-icon" aria-hidden="true">
                  <AppIcon name="check" />
                </span>
                <span>Published in the catalog</span>
              </p>
            </div>
          </div>

          <template v-if="upload.status === 'queued' || upload.status === 'processing'">
            <LoadingSkeleton layout="line" />
            <p v-if="upload.subtitleDraftStatus === 'requested'" role="status">
              {{
                upload.status === 'queued' ? 'Subtitle draft queued…' : 'Generating subtitle draft…'
              }}
            </p>
            <p v-else role="status">
              {{
                upload.status === 'queued'
                  ? 'Waiting in the processing queue…'
                  : 'Checking audio and preparing subtitles…'
              }}
            </p>
            <button
              v-if="error"
              class="practice-button"
              type="button"
              :disabled="busy"
              @click="refresh"
            >
              Check status
            </button>
          </template>
          <form v-else-if="needsDetails" class="uploads-form" @submit.prevent="correctMetadata">
            <p>Check the song details so we can look for matching timed subtitles.</p>
            <label>
              Title
              <input name="title" :value="upload.metadata.title" maxlength="300" required />
            </label>
            <label>
              Artist
              <input name="artist" :value="upload.metadata.artist" maxlength="300" required />
            </label>
            <label>
              Album
              <input name="album" :value="upload.metadata.album ?? ''" maxlength="300" />
            </label>
            <p v-if="editing">
              Leave the album empty if you are not sure of its name. We will search for release
              information and subtitles again.
            </p>
            <button
              class="practice-button practice-button-primary upload-primary-action"
              type="submit"
              :disabled="busy"
            >
              Save details
            </button>
            <button v-if="editing" class="practice-button" type="button" @click="editing = false">
              Keep current details
            </button>
          </form>
          <template v-else-if="upload.status === 'needs_subtitles'">
            <p>
              We couldn’t find timed subtitles for this recording. Upload an .srt file timed to your
              audio. Use one phrase per cue and include when it starts and ends.
            </p>
            <button class="practice-button" type="button" :disabled="busy" @click="editing = true">
              Edit song details
            </button>
            <p v-if="upload.error" class="upload-error" role="alert">{{ upload.error }}</p>
            <button
              v-if="upload.subtitleDraftStatus === 'available'"
              class="practice-button"
              type="button"
              :disabled="busy"
              @click="generateDraft"
            >
              Generate subtitle draft
            </button>
            <SubtitleDraftEditor
              v-else-if="upload.subtitleDraftStatus === 'ready'"
              :key="upload.uploadId"
              :upload-id="upload.uploadId"
              :busy="busy"
              @submit="submitSrt"
            />
            <form class="uploads-form" @submit.prevent="uploadSrt">
              <label>
                SRT file
                <input name="file" type="file" accept=".srt" required />
              </label>
              <button
                class="practice-button practice-button-primary upload-primary-action"
                type="submit"
                :disabled="busy"
              >
                Submit subtitles
              </button>
            </form>
          </template>
          <p v-else-if="upload.status === 'failed'" role="alert">
            {{ upload.error ?? 'The recording could not be processed.' }}
          </p>
          <p v-else-if="upload.status === 'withdrawn'" role="status">
            This recording is no longer public.
          </p>

          <div
            v-if="
              (upload.status === 'published' && upload.songId) ||
              canWithdraw ||
              upload.status === 'withdrawn'
            "
            class="upload-actions"
          >
            <RouterLink
              v-if="upload.status === 'published' && upload.songId"
              class="practice-button practice-button-primary upload-primary-action"
              :to="{ name: 'song', params: { songId: upload.songId } }"
              @click="openCatalogEntry($event, upload.songId)"
            >
              Open catalog entry
            </RouterLink>
            <button
              v-if="canWithdraw"
              class="upload-text-button upload-withdraw"
              type="button"
              :disabled="busy"
              @click="withdraw"
            >
              {{ upload.status === 'published' ? 'Withdraw recording' : 'Cancel upload' }}
            </button>
            <button
              v-if="upload.status === 'withdrawn'"
              class="upload-text-button upload-withdraw"
              type="button"
              :disabled="busy"
              @click="deleteRecording"
            >
              Delete recording
            </button>
          </div>
        </section>

        <div
          v-if="upload.enrichment && !needsDetails"
          class="practice-panel uploads-panel upload-enrichment-panel"
        >
          <ReleaseInformation :release="upload.enrichment" />
        </div>
      </template>
    </div>

    <section
      v-if="user && (loadingRecordings || uploads.length)"
      class="uploads-recordings"
      aria-labelledby="uploads-recordings-heading"
    >
      <h2 id="uploads-recordings-heading">Your recordings</h2>
      <div class="practice-panel uploads-recordings-panel">
        <LoadingSkeleton
          v-if="loadingRecordings"
          class="uploads-list"
          layout="list"
          label="Loading recordings…"
        />
        <ul v-else class="catalog-song-list uploads-list">
          <li v-for="item in uploads" :key="item.uploadId">
            <SongRow
              :song="uploadRow(item)"
              trailing-duration
              :aria-pressed="upload?.uploadId === item.uploadId"
              :disabled="busy"
              @click="selectUpload(item)"
            />
          </li>
        </ul>
        <button
          v-if="upload"
          class="upload-another-row"
          type="button"
          :disabled="busy"
          @click="reset"
        >
          <span class="upload-another-icon" aria-hidden="true">+</span>
          <span>Upload another recording</span>
        </button>
      </div>
    </section>
  </main>
  <AppNavigation>
    <template #footer>
      <button
        v-if="user"
        class="uploads-sign-out uploads-sign-out-desktop"
        type="button"
        :disabled="busy"
        @click="logout"
      >
        Sign out
      </button>
    </template>
  </AppNavigation>
</template>

<style src="./uploads-page.css"></style>
