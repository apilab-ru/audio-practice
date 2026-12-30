<script setup lang="ts">
import type { components } from '../../../shared/api/schema';

defineProps<{ release: components['schemas']['ReleaseMetadata'] }>();
</script>

<template>
  <section class="release-information" aria-labelledby="release-heading">
    <h3 id="release-heading">Release information</h3>
    <p v-if="release.album">{{ release.album }}</p>
    <p v-if="release.year">{{ release.year }}</p>
    <p v-if="release.genres.length || release.styles.length">
      {{ [...release.genres, ...release.styles].join(', ') }}
    </p>
    <a :href="release.sourceUrl">Data provided by Discogs</a>
  </section>
</template>

<style src="./release-information.css"></style>
