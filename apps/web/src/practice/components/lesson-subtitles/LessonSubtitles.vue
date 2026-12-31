<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import type { OfflineLesson } from '../../../offline/models/offline-lesson';
import { AppIcon } from '../../../shared/components/app-icon';

const props = defineProps<{ songId: string; cues: OfflineLesson['cues']; currentCueId?: string }>();

const route = useRoute();
const details = ref<HTMLDetailsElement>();
const currentNumber = computed(
  () => props.cues.findIndex(({ id }) => id === props.currentCueId) + 1,
);

/** Bring the phrase where the learner stopped into view when the list opens. */
function showCurrentCue(): void {
  if (!details.value?.open) return;

  details.value.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
}
</script>

<template>
  <details ref="details" class="practice-panel lesson-subtitles" @toggle="showCurrentCue">
    <summary>
      <span>
        <span class="lesson-subtitles-title">Subtitles</span>
        <span v-if="currentNumber" class="lesson-subtitles-position">
          Stopped at phrase {{ currentNumber }} of {{ cues.length }}
        </span>
      </span>
      <AppIcon name="chevron-down" />
    </summary>
    <ol aria-label="Phrases">
      <li v-for="(cue, index) in cues" :key="cue.id">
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
          <span class="lesson-subtitles-number">{{ index + 1 }}</span>
          <span class="lesson-subtitles-text">
            {{ cue.text }}
            <span v-if="cue.id === currentCueId" class="lesson-subtitles-marker">
              You stopped here
            </span>
          </span>
        </RouterLink>
      </li>
    </ol>
  </details>
</template>

<style src="./lesson-subtitles.css"></style>
