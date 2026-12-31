<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { formatSongDuration } from '../../../catalog/models/catalog-song';
import { AppIcon } from '../../../shared/components/app-icon';
import type { LessonSubtitlesProps } from './lesson-subtitles.models';

const props = defineProps<LessonSubtitlesProps>();

const route = useRoute();
const currentNumber = computed(
  () => props.cues.findIndex(({ id }) => id === props.currentCueId) + 1,
);
</script>

<template>
  <details class="practice-panel lesson-subtitles">
    <summary>
      <span class="lesson-subtitles-summary">
        <span class="lesson-subtitles-title">Subtitles</span>
        <span v-if="currentNumber" class="lesson-subtitles-position">
          Stopped at phrase {{ currentNumber }} of {{ cues.length }}
        </span>
      </span>
      <AppIcon name="chevron-down" />
    </summary>
    <ol aria-label="Phrases">
      <li v-for="cue in cues" :key="cue.id">
        <RouterLink
          :to="{
            name: 'practice',
            params: { songId },
            query: {
              ...route.query,
              ...(route.name === 'downloads' ? { returnTo: 'downloads' } : {}),
              ...(route.name === 'catalog' ? { returnTo: 'catalog', song: songId } : {}),
              cue: cue.id,
            },
          }"
          :aria-current="cue.id === currentCueId ? 'true' : undefined"
        >
          <span class="lesson-subtitles-number">{{ formatSongDuration(cue.startMs) }}</span>
          <span class="lesson-subtitles-text">
            {{ cue.text }}
          </span>
        </RouterLink>
      </li>
    </ol>
  </details>
</template>

<style src="./lesson-subtitles.css"></style>
