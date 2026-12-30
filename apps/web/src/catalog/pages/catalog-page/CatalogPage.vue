<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { AppIcon } from '../../../shared/components/app-icon';
import { SongRow } from '../../components/song-row';
import { useCatalog } from '../../composables/use-catalog';

const route = useRoute();
const router = useRouter();

const search = computed(() => String(route.query.q ?? ''));
const genreKey = computed(() => String(route.query.genre ?? ''));
const album = computed(() => String(route.query.album ?? ''));
const filters = computed(() => ({ q: search.value, genre: genreKey.value, album: album.value }));
const { options, results: visibleSongs, loading, failed, retry } = useCatalog(filters);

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
      <p v-if="loading" class="practice-panel" role="status">Loading songs…</p>
      <div v-else-if="failed" class="practice-panel catalog-empty">
        <p role="alert">The catalog is unavailable.</p>
        <button class="practice-button" type="button" @click="retry">Retry</button>
      </div>
      <ul v-else-if="visibleSongs.length" class="catalog-song-list">
        <li v-for="song in visibleSongs" :key="song.id">
          <SongRow
            :song="song"
            :to="{ name: 'song', params: { songId: song.id }, query: route.query }"
          />
        </li>
      </ul>
      <div v-else class="practice-panel catalog-empty">
        <p>No songs match your search.</p>
        <RouterLink class="practice-button" :to="{ name: 'catalog' }">Clear filters</RouterLink>
      </div>
    </section>
  </main>

  <AppNavigation />
</template>

<style src="./catalog-page.css"></style>
