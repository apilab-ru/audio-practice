<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { ReleaseInformation } from '../../../catalog/components/release-information';
import { SongCover } from '../../../catalog/components/song-cover';
import { SongRow } from '../../../catalog/components/song-row';
import { AppNavigation } from '../../../shared/components/app-navigation';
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

const editing = ref(false);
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
    coverUrl: uploadCoverUrl(item.uploadId, item.metadata),
  };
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
      <h1>Uploads</h1>
      <button v-if="user" class="practice-button" type="button" :disabled="busy" @click="logout">
        Sign out
      </button>
    </header>

    <p v-if="error" class="upload-error" role="alert">{{ error }}</p>
    <p v-if="connecting" role="status">Checking sign-in…</p>
    <section v-else-if="!user" class="practice-panel uploads-panel">
      <h2>Sign in to upload</h2>
      <GoogleSignIn @credential="login" />
      <button v-if="error" class="practice-button" type="button" :disabled="busy" @click="restore">
        Check session
      </button>
    </section>

    <section v-else-if="!upload" class="practice-panel uploads-panel">
      <h2>Upload a recording</h2>
      <form class="uploads-form" @submit.prevent="uploadAudio">
        <label>
          Audio file
          <input name="file" type="file" accept=".mp3,.wav,.aac,.m4a,.flac,.ogg" required />
        </label>
        <label class="upload-permission">
          <input name="sharing_confirmed" type="checkbox" required />
          <span>
            I have permission to share this recording and its subtitles publicly and for offline
            download.
          </span>
        </label>
        <button class="practice-button" :disabled="busy" type="submit">Upload recording</button>
      </form>
    </section>

    <section v-else class="practice-panel uploads-panel">
      <h2>
        {{ upload.metadata.title || 'Current recording' }}
        <span v-if="upload.metadata.artist" class="upload-artist">
          · {{ upload.metadata.artist }}
        </span>
      </h2>
      <template v-if="upload.status === 'queued' || upload.status === 'processing'">
        <p v-if="upload.subtitleDraftStatus === 'requested'" role="status">
          {{ upload.status === 'queued' ? 'Subtitle draft queued…' : 'Generating subtitle draft…' }}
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
        <SongCover
          class="upload-cover"
          :cover-url="uploadCoverUrl(upload.uploadId, upload.metadata)"
        />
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
        <button class="practice-button" type="submit" :disabled="busy">Save details</button>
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
          <button class="practice-button" type="submit" :disabled="busy">Submit subtitles</button>
        </form>
      </template>
      <template v-else-if="upload.status === 'published'">
        <p role="status">Published in the catalog.</p>
        <RouterLink
          v-if="upload.songId"
          class="practice-button"
          :to="{ name: 'song', params: { songId: upload.songId } }"
        >
          Open catalog entry
        </RouterLink>
      </template>
      <p v-else-if="upload.status === 'failed'" role="alert">
        {{ upload.error ?? 'The recording could not be processed.' }}
      </p>
      <p v-else role="status">This recording is no longer public.</p>
      <ReleaseInformation v-if="upload.enrichment && !needsDetails" :release="upload.enrichment" />
      <button
        v-if="canWithdraw"
        class="practice-button upload-withdraw"
        type="button"
        :disabled="busy"
        @click="withdraw"
      >
        {{ upload.status === 'published' ? 'Withdraw recording' : 'Cancel upload' }}
      </button>
      <button
        v-if="
          upload.status === 'withdrawn' ||
          upload.status === 'failed' ||
          upload.status === 'published'
        "
        class="practice-button"
        type="button"
        :disabled="busy"
        @click="reset"
      >
        Upload another recording
      </button>
      <button
        v-if="upload.status === 'withdrawn'"
        class="practice-button upload-withdraw"
        type="button"
        :disabled="busy"
        @click="deleteRecording"
      >
        Delete recording
      </button>
    </section>
    <section v-if="user && uploads.length" class="practice-panel uploads-panel">
      <h2>Your recordings</h2>
      <ul class="catalog-song-list uploads-list">
        <li v-for="item in uploads" :key="item.uploadId">
          <SongRow
            :song="uploadRow(item)"
            :aria-pressed="upload?.uploadId === item.uploadId"
            :disabled="busy"
            @click="selectUpload(item)"
          />
        </li>
      </ul>
    </section>
  </main>
  <AppNavigation />
</template>

<style src="./uploads-page.css"></style>
