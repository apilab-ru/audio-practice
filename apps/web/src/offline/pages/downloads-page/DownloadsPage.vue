<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { SongRow } from '../../../catalog/components/song-row';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { listSavedLessons } from '../../api/offline-library';
import { fromSavedLesson, type SavedLesson } from '../../models/offline-lesson';

const lessons = ref<SavedLesson[]>([]);
const status = ref<'loading' | 'loaded' | 'failed'>('loading');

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

onMounted((): void => {
  void loadDownloads();
});
</script>

<template>
  <main class="practice-page downloads-page">
    <h1>Downloads</h1>
    <p v-if="status === 'loading'" role="status">Checking downloads…</p>
    <div v-else-if="status === 'failed'" class="practice-panel downloads-empty">
      <p role="alert">Could not open offline storage.</p>
      <button class="practice-button" type="button" @click="loadDownloads">Retry</button>
    </div>
    <ul v-else-if="lessons.length" class="catalog-song-list">
      <li v-for="item in lessons" :key="item.lesson.songId">
        <SongRow
          :song="fromSavedLesson(item.lesson)"
          :to="{
            name: 'song',
            params: { songId: item.lesson.songId },
            query: { from: 'downloads' },
          }"
        >
          <span v-if="!item.ready">Download incomplete</span>
        </SongRow>
      </li>
    </ul>
    <div v-else class="practice-panel downloads-empty">
      <p>No lessons downloaded.</p>
      <RouterLink class="practice-button" :to="{ name: 'catalog' }">Find a song</RouterLink>
    </div>
  </main>
  <AppNavigation />
</template>

<style src="./downloads-page.css"></style>
