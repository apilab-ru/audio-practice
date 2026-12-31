<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  openSavedLesson,
  removeSavedLesson,
  saveLesson,
} from '../../../offline/api/offline-library';
import { OfflineRecording } from '../../../offline/components/offline-recording';
import type { SavedLesson } from '../../../offline/models/offline-lesson';
import { LessonSubtitles } from '../../../practice/components/lesson-subtitles';
import { useLessonPosition } from '../../../practice/composables/use-lesson-position';
import { isCatalogPreviewEnabled } from '../../../shared/api/catalog-config';
import { AppIcon } from '../../../shared/components/app-icon';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { getCatalogSong, type ApiSongDetail } from '../../api/catalog-client';
import { ReleaseInformation } from '../../components/release-information';
import { SongCover } from '../../components/song-cover';
import { SongRow } from '../../components/song-row';
import { useCatalog } from '../../composables/use-catalog';
import { formatSongDuration } from '../../models/catalog-song';

const catalogPreviewEnabled = isCatalogPreviewEnabled();
const route = useRoute();
const router = useRouter();

const search = computed(() => String(route.query.q ?? ''));
const genreKey = computed(() => String(route.query.genre ?? ''));
const album = computed(() => String(route.query.album ?? ''));
const filters = computed(() => ({ q: search.value, genre: genreKey.value, album: album.value }));
const { options, results: visibleSongs, loading, failed, retry } = useCatalog(filters);
const selectedSong = computed(() => {
  const requestedId = String(route.query.song ?? '');

  return visibleSongs.value.find(({ id }) => id === requestedId) ?? visibleSongs.value[0];
});
const selectedSongId = computed(() => selectedSong.value?.id ?? '');
const currentCueId = useLessonPosition(selectedSongId);
const detail = ref<ApiSongDetail>();
const detailLoading = ref(false);
const saved = ref<SavedLesson>();
const downloadBusy = ref(false);
const downloadError = ref('');

if (!catalogPreviewEnabled) {
  watch(
    selectedSongId,
    async (id, _, onCleanup): Promise<void> => {
      detail.value = undefined;
      saved.value = undefined;
      downloadError.value = '';
      detailLoading.value = Boolean(id);

      if (!id) return;

      const request = new AbortController();
      onCleanup((): void => request.abort());

      try {
        const cached = await openSavedLesson(id);

        if (!request.signal.aborted) saved.value = cached;
      } catch {
        // Online song details remain available if offline storage is unavailable.
      }

      if (request.signal.aborted) return;

      try {
        const result = await getCatalogSong(id, request.signal);

        if (!request.signal.aborted) detail.value = result;
      } catch {
        // Ignore background detail failures in the master-detail preview.
      } finally {
        if (!request.signal.aborted) detailLoading.value = false;
      }
    },
    { immediate: true },
  );
}

/** Select a song in the desktop master-detail view instead of opening a separate route. */
function selectSong(event: MouseEvent, songId: string): void {
  if (!window.matchMedia('(min-width: 900px)').matches) return;

  event.preventDefault();
  void router.replace({ name: 'catalog', query: { ...route.query, song: songId } });
}

/** Save the selected lesson for offline practice. */
async function downloadRecording(): Promise<void> {
  if (!selectedSongId.value || downloadBusy.value) return;

  const id = selectedSongId.value;
  downloadBusy.value = true;
  downloadError.value = '';

  try {
    const updated = await saveLesson(id);

    if (selectedSongId.value === id) saved.value = updated;
  } catch (problem) {
    if (selectedSongId.value === id) {
      downloadError.value =
        problem instanceof Error ? problem.message : 'The download was interrupted.';
    }
  } finally {
    downloadBusy.value = false;
  }
}

/** Remove the local offline copy of the selected song. */
async function removeRecording(): Promise<void> {
  if (!selectedSongId.value || downloadBusy.value) return;

  const id = selectedSongId.value;
  downloadBusy.value = true;
  downloadError.value = '';

  try {
    await removeSavedLesson(id);

    if (selectedSongId.value === id) saved.value = undefined;
  } catch (problem) {
    if (selectedSongId.value === id) {
      downloadError.value =
        problem instanceof Error ? problem.message : 'Could not remove download.';
    }
  } finally {
    downloadBusy.value = false;
  }
}

const genres = computed(() => [
  ...new Map(
    options.value.flatMap((song) => song.genres.map((genre) => [genre.key, genre])),
  ).values(),
]);
const albums = computed(() =>
  [...new Set(options.value.flatMap((song) => (song.album ? [song.album] : [])))].sort(),
);

/** Write the complete form state so quick filter changes compose with the search query. */
function applyFilters(event: Event): void {
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  const form = target.form;
  if (!form) return;

  const values = new FormData(form);
  void router.replace({
    name: 'catalog',
    query: {
      q: String(values.get('q') ?? '') || undefined,
      genre: String(values.get('genre') ?? '') || undefined,
      album: String(values.get('album') ?? '') || undefined,
    },
  });
}
</script>

<template>
  <main class="practice-page catalog-page">
    <div class="catalog-sidebar">
      <header class="catalog-brand">
        <span class="catalog-brand-icon"><AppIcon name="audio-lines" /></span>
        <span>Audio Practice</span>
      </header>

      <h1>Find a song</h1>
      <form class="catalog-filters" role="search" @submit.prevent>
        <label class="catalog-search">
          <AppIcon name="search" />
          <input
            name="q"
            type="search"
            aria-label="Search title or artist"
            placeholder="Search title or artist"
            :value="search"
            @input="applyFilters"
          />
        </label>
        <label class="catalog-select">
          <select name="genre" aria-label="Genre" :value="genreKey" @change="applyFilters">
            <option value="">All genres</option>
            <option v-for="genre in genres" :key="genre.key" :value="genre.key">
              {{ genre.label }}
            </option>
          </select>
          <AppIcon name="chevron-down" />
        </label>
        <label class="catalog-select">
          <select name="album" aria-label="Album" :value="album" @change="applyFilters">
            <option value="">All albums</option>
            <option v-for="name in albums" :key="name" :value="name">{{ name }}</option>
          </select>
          <AppIcon name="chevron-down" />
        </label>
      </form>

      <section class="catalog-results" aria-labelledby="catalog-results-heading">
        <div class="catalog-results-heading">
          <h2 id="catalog-results-heading">Songs</h2>
          <span v-if="!loading && !failed" role="status">
            {{ visibleSongs.length }} {{ visibleSongs.length === 1 ? 'song' : 'songs' }}
          </span>
        </div>
        <LoadingSkeleton v-if="loading" class="catalog-list" layout="list" label="Loading songs…" />
        <div v-else-if="failed" class="practice-panel catalog-empty">
          <p role="alert">The catalog is unavailable.</p>
          <button class="practice-button" type="button" @click="retry">Retry</button>
        </div>
        <ul v-else-if="visibleSongs.length" class="catalog-song-list catalog-list">
          <li v-for="song in visibleSongs" :key="song.id">
            <SongRow
              :song="song"
              trailing-duration
              :aria-pressed="selectedSong?.id === song.id"
              :to="{ name: 'song', params: { songId: song.id }, query: route.query }"
              @click="selectSong($event, song.id)"
            />
          </li>
        </ul>
        <div v-else class="practice-panel catalog-empty">
          <p>No songs match your search.</p>
          <RouterLink class="practice-button" :to="{ name: 'catalog' }">Clear filters</RouterLink>
        </div>
      </section>
    </div>

    <div v-if="loading && !selectedSong" class="catalog-detail">
      <LoadingSkeleton class="catalog-detail-cover" layout="song" />
    </div>
    <section v-else-if="selectedSong" class="catalog-detail" aria-label="Selected song">
      <div class="catalog-detail-identity">
        <SongCover
          class="catalog-detail-cover"
          :cover-url="selectedSong.coverUrl"
          :cover-style="selectedSong.coverStyle"
        />
        <div class="catalog-detail-copy">
          <h2>{{ selectedSong.title }}</h2>
          <p>{{ selectedSong.artist }} · {{ formatSongDuration(selectedSong.durationMs) }}</p>
          <ul class="catalog-detail-tags" aria-label="Lesson information">
            <li v-if="detail?.cues.length || saved?.lesson.cues.length">
              <AppIcon name="captions" />
              {{ detail?.cues.length ?? saved?.lesson.cues.length }} timed phrases
            </li>
            <li>
              <AppIcon name="languages" />
              English
            </li>
          </ul>
        </div>
      </div>

      <div v-if="saved?.ready" class="catalog-detail-modes">
        <RouterLink
          class="practice-button practice-button-primary"
          :to="{
            name: 'practice',
            params: { songId: selectedSong.id },
            query: { ...route.query, returnTo: 'catalog', song: selectedSong.id },
          }"
        >
          <AppIcon name="audio-lines" />
          Shadow and Repeat
        </RouterLink>
        <RouterLink
          class="practice-button"
          :to="{
            name: 'karaoke',
            params: { songId: selectedSong.id },
            query: { ...route.query, returnTo: 'catalog', song: selectedSong.id },
          }"
        >
          <AppIcon name="mic" />
          Karaoke
        </RouterLink>
      </div>

      <div v-if="saved?.ready" class="catalog-detail-status">
        <span class="catalog-detail-ready">
          <AppIcon name="check" />
          Ready offline
        </span>
        <button
          class="catalog-detail-remove"
          type="button"
          :disabled="downloadBusy"
          @click="removeRecording"
        >
          Remove download
        </button>
      </div>

      <LoadingSkeleton
        v-else-if="detailLoading && !saved"
        layout="button"
        label="Loading song details…"
      />
      <OfflineRecording
        v-else-if="!catalogPreviewEnabled"
        :saved="saved"
        :busy="downloadBusy"
        :error="downloadError"
        :downloadable="true"
        @save="downloadRecording"
        @remove="removeRecording"
      />

      <LessonSubtitles
        v-if="saved?.ready"
        open
        :song-id="selectedSong.id"
        :cues="saved.lesson.cues"
        :current-cue-id="currentCueId"
      />

      <ReleaseInformation
        v-if="detail?.enrichment"
        class="practice-panel"
        :release="detail.enrichment"
      />
    </section>
  </main>

  <AppNavigation />
</template>

<style src="./catalog-page.css"></style>
