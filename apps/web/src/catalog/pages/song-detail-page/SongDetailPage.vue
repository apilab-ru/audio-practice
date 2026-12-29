<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { SongCover } from '../../components/song-cover';
import { previewCatalog } from '../../data/preview-catalog';
import { formatSongDuration } from '../../models/catalog-song';

const route = useRoute();
const song = computed(() => previewCatalog.find(({ id }) => id === route.params.songId));
</script>

<template>
  <main class="practice-page song-detail">
    <header class="song-detail-header">
      <RouterLink
        class="practice-button song-detail-back"
        :to="{ name: 'catalog', query: route.query }"
        aria-label="Back to catalog"
      >
        <AppIcon name="arrow-left" />
      </RouterLink>
      <h1>Song details</h1>
    </header>

    <template v-if="song">
      <div class="song-detail-identity">
        <SongCover :cover-url="song.coverUrl" :cover-style="song.coverStyle" />
        <div>
          <h2>{{ song.title }}</h2>
          <p>{{ song.artist }} · {{ song.album }}</p>
          <p>
            {{ song.genres.map(({ label }) => label).join(', ') }} ·
            {{ formatSongDuration(song.durationMs) }}
          </p>
        </div>
      </div>
      <ul class="song-detail-tags" aria-label="Lesson information">
        <li v-if="song.cueCount"><AppIcon name="captions" /> {{ song.cueCount }} timed phrases</li>
        <li><AppIcon name="languages" /> English</li>
      </ul>

      <section class="practice-panel song-detail-availability">
        <h2>Offline practice</h2>
        <p>The recording and downloads are unavailable for this preview song.</p>
      </section>
    </template>
    <p v-else class="practice-panel">This song is unavailable.</p>
  </main>
</template>

<style src="./song-detail-page.css"></style>
