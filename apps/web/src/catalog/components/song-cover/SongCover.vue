<script setup lang="ts">
import { ref, watch } from 'vue';
import { AppIcon } from '../../../shared/components/app-icon';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import type { CatalogSong } from '../../models/catalog-song';

const props = defineProps<{
  coverUrl?: string;
  coverStyle?: CatalogSong['coverStyle'];
}>();

const failed = ref(false);
const loaded = ref(false);
watch(
  () => props.coverUrl,
  (): void => {
    failed.value = false;
    loaded.value = false;
  },
);
</script>

<template>
  <span class="song-cover" :data-art="coverStyle" aria-hidden="true">
    <template v-if="coverUrl && !failed">
      <LoadingSkeleton v-if="!loaded" class="song-cover-skeleton" layout="cover" />
      <img
        :key="coverUrl"
        :src="coverUrl"
        :class="{ 'song-cover-image-pending': !loaded }"
        alt=""
        @load="loaded = true"
        @error="failed = true"
      />
    </template>
    <AppIcon v-else-if="!coverStyle" name="audio-lines" />
  </span>
</template>

<style src="./song-cover.css"></style>
