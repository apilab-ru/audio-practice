<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { formatSongDuration } from '../../models/catalog-song';
import { SongCover } from '../song-cover';
import type { RowSong, SongRowProps } from './song-row.models';

/** Join the artist and duration that are known. */
function details({ artist, durationMs }: RowSong): string {
  return [artist, durationMs ? formatSongDuration(durationMs) : ''].filter(Boolean).join(' · ');
}

/** A row links to a route when given one and otherwise acts as a button. */
defineProps<SongRowProps>();
</script>

<template>
  <component
    :is="to ? RouterLink : 'button'"
    class="catalog-song"
    v-bind="to ? { to } : { type: 'button' }"
  >
    <SongCover :cover-url="song.coverUrl" :cover-style="song.coverStyle" />
    <span class="catalog-song-copy">
      <strong>{{ song.title }}</strong>
      <span v-if="trailingDuration ? song.artist : details(song)">
        {{ trailingDuration ? song.artist : details(song) }}
      </span>
      <slot />
    </span>
    <span v-if="trailingDuration && song.durationMs" class="catalog-song-duration">
      {{ formatSongDuration(song.durationMs) }}
    </span>
    <AppIcon name="chevron-right" />
  </component>
</template>

<style src="./song-row.css"></style>
