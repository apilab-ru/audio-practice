<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { SongCover } from '../../../catalog/components/song-cover';
import { SongRow } from '../../../catalog/components/song-row';
import { formatSongDuration } from '../../../catalog/models/catalog-song';
import { LessonSubtitles } from '../../../practice/components/lesson-subtitles';
import { AppIcon } from '../../../shared/components/app-icon';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import type { LoadStatus } from '../../../shared/models/load-status';
import { listSavedLessons, removeSavedLesson, saveLesson } from '../../api/offline-library';
import { fromSavedLesson, type SavedLesson } from '../../models/offline-lesson';

const route = useRoute();
const router = useRouter();
const lessons = ref<SavedLesson[]>([]);
const status = ref<LoadStatus>('loading');
const busy = ref(false);
const desktopError = ref('');
const selectedLesson = computed(() => {
  const requestedId = String(route.query.song ?? '');

  return lessons.value.find((item) => item.lesson.songId === requestedId) ?? lessons.value[0];
});

/** Select the clicked lesson in the desktop split view instead of opening a separate route. */
function selectDownload(event: MouseEvent, songId: string): void {
  if (!window.matchMedia('(min-width: 900px)').matches) return;

  event.preventDefault();
  desktopError.value = '';
  void router.replace({ name: 'downloads', query: { ...route.query, song: songId } });
}

/** Retry downloading an incomplete offline lesson. */
async function retryDownload(songId: string): Promise<void> {
  if (busy.value) return;

  busy.value = true;
  desktopError.value = '';

  try {
    const updated = await saveLesson(songId);
    lessons.value = lessons.value.map((item) => (item.lesson.songId === songId ? updated : item));
  } catch (problem) {
    desktopError.value =
      problem instanceof Error ? problem.message : 'Could not download the recording. Try again.';
  } finally {
    busy.value = false;
  }
}

/** Restore the lessons that are still in the device cache. */
async function loadDownloads(): Promise<void> {
  status.value = 'loading';

  try {
    lessons.value = await listSavedLessons();
    status.value = 'loaded';
  } catch {
    status.value = 'failed';
  }
}

/** Remove a saved lesson from offline storage and refresh the list. */
async function removeDownload(songId: string): Promise<void> {
  if (busy.value) return;

  busy.value = true;

  try {
    await removeSavedLesson(songId);
    lessons.value = lessons.value.filter((item) => item.lesson.songId !== songId);
  } finally {
    busy.value = false;
  }
}

onMounted((): void => {
  void loadDownloads();
});
</script>

<template>
  <main class="practice-page downloads-page">
    <div class="downloads-sidebar">
      <h1>Downloads</h1>
      <LoadingSkeleton
        v-if="status === 'loading'"
        class="downloads-list"
        layout="list"
        label="Checking downloads…"
      />
      <div v-else-if="status === 'failed'" class="practice-panel downloads-empty">
        <p role="alert">Could not open offline storage.</p>
        <button class="practice-button" type="button" @click="loadDownloads">Retry</button>
      </div>
      <ul v-else-if="lessons.length" class="catalog-song-list downloads-list">
        <li v-for="item in lessons" :key="item.lesson.songId">
          <SongRow
            :song="fromSavedLesson(item.lesson)"
            trailing-duration
            :aria-pressed="selectedLesson?.lesson.songId === item.lesson.songId"
            :to="{
              name: 'song',
              params: { songId: item.lesson.songId },
              query: { from: 'downloads' },
            }"
            @click="selectDownload($event, item.lesson.songId)"
          >
            <span v-if="!item.ready">Download incomplete</span>
          </SongRow>
        </li>
      </ul>
      <div v-else class="practice-panel downloads-empty">
        <p>No lessons downloaded.</p>
        <RouterLink class="practice-button" :to="{ name: 'catalog' }">Find a song</RouterLink>
      </div>
    </div>

    <div v-if="status === 'loading'" class="downloads-detail">
      <LoadingSkeleton class="downloads-detail-cover" layout="song" />
    </div>
    <section v-else-if="selectedLesson" class="downloads-detail" aria-label="Selected download">
      <div class="downloads-detail-identity">
        <SongCover
          class="downloads-detail-cover"
          :cover-url="fromSavedLesson(selectedLesson.lesson).coverUrl"
        />
        <div class="downloads-detail-copy">
          <h2>{{ selectedLesson.lesson.title }}</h2>
          <p>
            {{ selectedLesson.lesson.artist }} ·
            {{ formatSongDuration(selectedLesson.lesson.durationMs) }}
          </p>
          <ul class="downloads-detail-tags" aria-label="Lesson information">
            <li>
              <AppIcon name="captions" />
              {{ selectedLesson.lesson.cues.length }} timed phrases
            </li>
            <li>
              <AppIcon name="languages" />
              English
            </li>
          </ul>
        </div>
      </div>

      <div v-if="selectedLesson.ready" class="downloads-detail-modes">
        <RouterLink
          class="practice-button practice-button-primary"
          :to="{
            name: 'practice',
            params: { songId: selectedLesson.lesson.songId },
            query: { from: 'downloads', returnTo: 'downloads' },
          }"
        >
          <AppIcon name="audio-lines" />
          Shadow and Repeat
        </RouterLink>
        <RouterLink
          class="practice-button"
          :to="{
            name: 'karaoke',
            params: { songId: selectedLesson.lesson.songId },
            query: { from: 'downloads', returnTo: 'downloads' },
          }"
        >
          <AppIcon name="mic" />
          Karaoke
        </RouterLink>
      </div>

      <div class="downloads-detail-status">
        <span class="downloads-detail-ready">
          <AppIcon name="check" />
          {{ selectedLesson.ready ? 'Ready offline' : 'Download incomplete' }}
        </span>
        <button
          v-if="!selectedLesson.ready"
          class="practice-button"
          type="button"
          :disabled="busy"
          @click="retryDownload(selectedLesson.lesson.songId)"
        >
          Retry download
        </button>
        <button
          class="downloads-detail-remove"
          type="button"
          :disabled="busy"
          @click="removeDownload(selectedLesson.lesson.songId)"
        >
          Remove download
        </button>
      </div>
      <p v-if="desktopError" role="alert">{{ desktopError }}</p>

      <LessonSubtitles
        class="downloads-detail-subtitles"
        open
        :song-id="selectedLesson.lesson.songId"
        :cues="selectedLesson.lesson.cues"
      />
    </section>
  </main>
  <AppNavigation />
</template>

<style src="./downloads-page.css"></style>
