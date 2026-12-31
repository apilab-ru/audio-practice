<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { isCatalogPreviewEnabled } from '../../../shared/api/catalog-config';
import type { LoadStatus } from '../../../shared/models/load-status';
import { AppIcon } from '../../../shared/components/app-icon';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { getCatalogSong, type ApiSongDetail } from '../../api/catalog-client';
import {
  findRunningSave,
  openSavedLesson,
  removeSavedLesson,
  saveLesson,
} from '../../../offline/api/offline-library';
import { OfflineRecording } from '../../../offline/components/offline-recording';
import type { SavedLesson } from '../../../offline/models/offline-lesson';
import { listUploads } from '../../../uploads/api/uploads-client';
import { hasUploadsToSave, savePublishedUploads } from '../../../uploads/storage/device-saves';
import { LessonSubtitles } from '../../../practice/components/lesson-subtitles';
import { useLessonPosition } from '../../../practice/composables/use-lesson-position';
import { ReleaseInformation } from '../../components/release-information';
import { SongCover } from '../../components/song-cover';
import { previewCatalog } from '../../data/preview-catalog';
import { fromSavedLesson } from '../../../offline/models/offline-lesson';
import { formatSongDuration, fromApiSong } from '../../models/catalog-song';

const catalogPreviewEnabled = isCatalogPreviewEnabled();
const route = useRoute();
const router = useRouter();
const fromDownloads = computed(() => route.query.from === 'downloads');
const backLink = computed(() => {
  if (fromDownloads.value) return { name: 'downloads' };

  return { name: 'catalog', query: route.query };
});
const songId = computed(() => String(route.params.songId ?? ''));
const currentCueId = useLessonPosition(songId);
const detail = ref<ApiSongDetail>();
const saved = ref<SavedLesson>();
const downloadBusy = ref(false);
const downloadError = ref('');
const status = ref<LoadStatus>('loaded');
const attempt = ref(0);
const song = computed(() => {
  if (catalogPreviewEnabled) return previewCatalog.find(({ id }) => id === songId.value);

  if (detail.value) return { ...fromApiSong(detail.value), cueCount: detail.value.cues.length };

  if (saved.value) {
    const lesson = saved.value.lesson;
    return { ...fromSavedLesson(lesson), cueCount: lesson.cues.length };
  }

  return undefined;
});

if (!catalogPreviewEnabled) {
  watch(
    [songId, attempt],
    async ([id], _, onCleanup): Promise<void> => {
      const request = new AbortController();
      onCleanup((): void => request.abort());
      status.value = 'loading';
      detail.value = undefined;
      saved.value = undefined;
      downloadError.value = '';
      const running = findRunningSave(id);

      try {
        const cached = await openSavedLesson(id);

        if (request.signal.aborted) return;

        saved.value = cached;

        if (cached && (fromDownloads.value || !navigator.onLine)) {
          status.value = 'loaded';

          return;
        }
      } catch {
        // Online song details remain available if the device cannot open offline storage.
      }

      if (request.signal.aborted) return;

      try {
        const result = await getCatalogSong(id, request.signal);

        if (request.signal.aborted) return;

        detail.value = result;
        status.value = 'loaded';

        if (!saved.value) await followUploadSave(id, request.signal, running);
      } catch {
        if (!request.signal.aborted) status.value = 'failed';
      }
    },
    { immediate: true },
  );
}

/** Show the save that follows an upload from this device, and start it if it is still due. */
async function followUploadSave(
  id: string,
  signal: AbortSignal,
  running?: Promise<SavedLesson | undefined>,
): Promise<void> {
  if (!running && hasUploadsToSave()) {
    try {
      savePublishedUploads(await listUploads());
    } catch {
      // The download button remains available, for example after signing out.
    }
  }

  const save = running ?? findRunningSave(id);

  if (save && !signal.aborted) await updateOfflineRecording(() => save);
}

/** Handle the Escape shortcut to return to the previous screen. */
function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;

  event.preventDefault();
  void router.push(backLink.value);
}

onMounted((): void => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount((): void => {
  window.removeEventListener('keydown', handleKeydown);
});

/** Save the lesson to the device through the service worker. */
function downloadRecording(): void {
  void updateOfflineRecording(saveLesson);
}

/** Remove the local copy and return to Downloads when opened from there. */
async function removeRecording(): Promise<void> {
  await updateOfflineRecording(async (id): Promise<undefined> => {
    await removeSavedLesson(id);

    if (fromDownloads.value && songId.value === id) {
      await router.replace({ name: 'downloads' });
    }

    return undefined;
  });
}

/** Update local state for the currently selected song. */
async function updateOfflineRecording(
  action: (id: string) => Promise<SavedLesson | undefined>,
): Promise<void> {
  const id = songId.value;
  downloadBusy.value = true;
  downloadError.value = '';

  try {
    const updated = await action(id);

    if (songId.value === id) saved.value = updated;
  } catch (problem) {
    if (songId.value === id) {
      downloadError.value =
        problem instanceof Error ? problem.message : 'The download was interrupted.';
    }
  } finally {
    downloadBusy.value = false;
  }
}
</script>

<template>
  <main class="practice-page song-detail">
    <header class="song-detail-header" :class="{ 'song-detail-header-desktop': Boolean(song) }">
      <RouterLink
        class="practice-button song-detail-back"
        :to="backLink"
        :aria-label="fromDownloads ? 'Back to downloads' : 'Back to catalog'"
      >
        <AppIcon name="arrow-left" />
        <kbd class="song-detail-key" aria-hidden="true">Esc</kbd>
      </RouterLink>
      <h1>Song details</h1>
    </header>

    <template v-if="song">
      <div class="song-detail-identity">
        <SongCover :cover-url="song.coverUrl" :cover-style="song.coverStyle" />
        <div>
          <h2>{{ song.title }}</h2>
          <p>
            {{ song.artist }}
            <template v-if="song.album">· {{ song.album }}</template>
            · {{ formatSongDuration(song.durationMs) }}
          </p>
          <p class="song-detail-meta-mobile">
            <template v-if="song.cueCount">{{ song.cueCount }} timed phrases · </template>
            English
          </p>
        </div>
      </div>
      <ul class="song-detail-tags" aria-label="Lesson information">
        <li v-if="song.cueCount">
          <AppIcon name="captions" />
          {{ song.cueCount }} timed phrases
        </li>
        <li>
          <AppIcon name="languages" />
          English
        </li>
      </ul>

      <OfflineRecording
        v-if="!catalogPreviewEnabled"
        :saved="saved"
        :busy="downloadBusy"
        :error="downloadError"
        :downloadable="Boolean(detail || saved)"
        @save="downloadRecording"
        @remove="removeRecording"
      />
      <section v-else class="practice-panel song-detail-availability">
        <h2>Offline download</h2>
        <p>The recording and downloads are unavailable for this preview song.</p>
      </section>

      <ReleaseInformation
        v-if="detail?.enrichment"
        class="practice-panel song-detail-release"
        :release="detail.enrichment"
      />

      <LessonSubtitles
        v-if="saved?.ready"
        open
        :song-id="songId"
        :cues="saved.lesson.cues"
        :current-cue-id="currentCueId"
      />

      <div v-if="saved?.ready" class="song-detail-modes">
        <RouterLink
          class="practice-button practice-button-primary song-detail-primary-mode"
          :to="{ name: 'practice', params: { songId }, query: route.query }"
        >
          <AppIcon name="audio-lines" />
          Shadow and Repeat
        </RouterLink>
        <RouterLink
          class="practice-button song-detail-back-bottom"
          :to="backLink"
          :aria-label="fromDownloads ? 'Back to downloads' : 'Back to catalog'"
        >
          <AppIcon name="arrow-left" />
          Back
        </RouterLink>
        <RouterLink
          class="practice-button"
          :to="{ name: 'karaoke', params: { songId }, query: route.query }"
        >
          <AppIcon name="mic" />
          Karaoke
        </RouterLink>
      </div>
      <div v-else class="song-detail-modes song-detail-modes-single">
        <RouterLink
          class="practice-button song-detail-back-bottom"
          :to="backLink"
          :aria-label="fromDownloads ? 'Back to downloads' : 'Back to catalog'"
        >
          <AppIcon name="arrow-left" />
          Back
        </RouterLink>
      </div>
    </template>
    <LoadingSkeleton
      v-else-if="status === 'loading'"
      class="song-detail-skeleton"
      layout="song"
      label="Loading song…"
    />
    <div v-else-if="status === 'failed'" class="practice-panel">
      <p role="alert">Could not load this song.</p>
      <button class="practice-button" type="button" @click="attempt++">Retry</button>
    </div>
    <p v-else class="practice-panel">This song is unavailable.</p>
  </main>
</template>

<style src="./song-detail-page.css"></style>
