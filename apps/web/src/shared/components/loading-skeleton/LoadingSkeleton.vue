<script setup lang="ts">
defineProps<{
  layout: 'list' | 'song' | 'panel' | 'lyrics' | 'editor' | 'line' | 'button' | 'cover';
  label?: string;
}>();
</script>

<template>
  <span class="loading-skeleton" :data-layout="layout" :role="label ? 'status' : undefined">
    <span v-if="label" class="loading-skeleton-label">{{ label }}</span>
    <span
      v-if="layout === 'list' || layout === 'song'"
      class="loading-skeleton-rows"
      aria-hidden="true"
    >
      <span v-for="row in layout === 'list' ? 4 : 1" :key="row" class="loading-skeleton-row">
        <span class="loading-skeleton-shape loading-skeleton-cover"></span>
        <span class="loading-skeleton-copy">
          <span class="loading-skeleton-shape"></span>
          <span class="loading-skeleton-shape"></span>
        </span>
        <span v-if="layout === 'list'" class="loading-skeleton-shape loading-skeleton-time"></span>
      </span>
      <span v-if="layout === 'song'" class="loading-skeleton-song-actions">
        <span class="loading-skeleton-shape"></span>
        <span class="loading-skeleton-shape"></span>
      </span>
    </span>
    <span
      v-else-if="layout === 'panel' || layout === 'lyrics' || layout === 'editor'"
      class="loading-skeleton-lines"
      aria-hidden="true"
    >
      <span
        v-for="line in layout === 'panel' ? 3 : 5"
        :key="line"
        class="loading-skeleton-shape"
      ></span>
    </span>
    <span v-else class="loading-skeleton-shape" aria-hidden="true"></span>
  </span>
</template>

<style src="./loading-skeleton.css"></style>
