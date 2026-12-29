<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { SongCover } from '../../components/song-cover';
import { previewCatalog } from '../../data/preview-catalog';
import { formatSongDuration } from '../../models/catalog-song';

const songs = previewCatalog;
const route = useRoute();
const router = useRouter();

const genres = [
  ...new Map(songs.flatMap((song) => song.genres.map((genre) => [genre.key, genre]))).values(),
];
const albums = [...new Set(songs.map((song) => song.album))].sort();

const search = computed(() => String(route.query.q ?? ''));
const genreKey = computed(() => String(route.query.genre ?? ''));
const album = computed(() => String(route.query.album ?? ''));

const visibleSongs = computed(() => {
  const term = search.value.trim().toLowerCase();

  return songs.filter(
    (song) =>
      (!term ||
        song.title.toLowerCase().includes(term) ||
        song.artist.toLowerCase().includes(term)) &&
      (!genreKey.value || song.genres.some((genre) => genre.key === genreKey.value)) &&
      (!album.value || song.album === album.value),
  );
});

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
        <span role="status"
          >{{ visibleSongs.length }} {{ visibleSongs.length === 1 ? 'song' : 'songs' }}</span
        >
      </div>
      <ul v-if="visibleSongs.length" class="catalog-song-list">
        <li v-for="song in visibleSongs" :key="song.id">
          <RouterLink
            class="catalog-song"
            :to="{ name: 'song', params: { songId: song.id }, query: route.query }"
          >
            <SongCover :cover-url="song.coverUrl" :cover-style="song.coverStyle" />
            <span class="catalog-song-copy">
              <strong>{{ song.title }}</strong>
              <span>{{ song.artist }} · {{ formatSongDuration(song.durationMs) }}</span>
            </span>
            <AppIcon name="chevron-right" />
          </RouterLink>
        </li>
      </ul>
      <div v-else class="practice-panel catalog-empty">
        <p>No songs match your search.</p>
        <RouterLink class="practice-button" :to="{ name: 'catalog' }">Clear filters</RouterLink>
      </div>
    </section>
  </main>

  <nav class="catalog-navigation" aria-label="Main navigation">
    <RouterLink :to="{ name: 'catalog' }" aria-current="page">
      <AppIcon name="search" />
      Catalog
    </RouterLink>
    <button type="button" disabled><AppIcon name="download" /> Downloads</button>
    <button type="button" disabled><AppIcon name="upload-cloud" /> Uploads</button>
  </nav>
</template>

<style src="./catalog-page.css"></style>
