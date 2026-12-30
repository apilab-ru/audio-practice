<script setup lang="ts">
import { computed } from 'vue';
import type { components } from '../../../shared/api/schema';

const props = defineProps<{ release: components['schemas']['ReleaseMetadata'] }>();

const genres = computed(() => [...props.release.genres, ...props.release.styles].join(', '));
</script>

<template>
  <section class="release-information" aria-labelledby="release-heading">
    <h3 id="release-heading">Release information</h3>
    <dl v-if="release.album || release.year || genres" class="release-details">
      <template v-if="release.album">
        <dt>Release</dt>
        <dd>{{ release.album }}</dd>
      </template>
      <template v-if="release.year">
        <dt>Year</dt>
        <dd>{{ release.year }}</dd>
      </template>
      <template v-if="genres">
        <dt>Genre</dt>
        <dd>{{ genres }}</dd>
      </template>
    </dl>
    <a :href="release.sourceUrl">Data provided by Discogs</a>
  </section>
</template>

<style src="./release-information.css"></style>
