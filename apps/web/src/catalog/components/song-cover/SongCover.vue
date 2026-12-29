<script setup lang="ts">
import { ref, watch } from 'vue';
import { AppIcon } from '../../../shared/components/app-icon';
import type { CatalogSong } from '../../models/catalog-song';

const props = defineProps<{
  coverUrl?: string;
  coverStyle?: CatalogSong['coverStyle'];
}>();

const failed = ref(false);
watch(
  () => props.coverUrl,
  (): void => {
    failed.value = false;
  },
);
</script>

<template>
  <span class="song-cover" :data-art="coverStyle" aria-hidden="true">
    <img v-if="coverUrl && !failed" :src="coverUrl" alt="" @error="failed = true" />
    <AppIcon v-else-if="!coverStyle" name="audio-lines" />
  </span>
</template>

<style src="./song-cover.css"></style>
