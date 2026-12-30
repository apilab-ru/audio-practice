<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import type { OfflineLesson } from '../../../offline/models/offline-lesson';
import { SpokenPhrase } from '../../../practice/components/spoken-phrase';
import type { WordResult } from '../../../practice/models/word-match';

const FOCUS_HEIGHT = 0.36;

const props = defineProps<{
  cues: OfflineLesson['cues'];
  words: Record<number, WordResult[]>;
  activeIndex: number;
}>();

const stage = ref<HTMLElement>();

/** Describe how far a line is from the active one. */
function describePlace(index: number): 'past' | 'active' | 'next' | 'later' {
  if (index < props.activeIndex) return 'past';

  if (index === props.activeIndex) return 'active';

  return index === props.activeIndex + 1 ? 'next' : 'later';
}

/** Move the active line to its fixed place on the screen. */
function showActiveLine(): void {
  const line = stage.value?.querySelectorAll('li')[Math.max(0, props.activeIndex)];

  if (!stage.value || !line) return;

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  stage.value.scrollTo({
    top: line.offsetTop + line.offsetHeight / 2 - stage.value.clientHeight * FOCUS_HEIGHT,
    behavior: calm ? 'instant' : 'smooth',
  });
}

watch(
  () => props.activeIndex,
  async (): Promise<void> => {
    await nextTick();
    showActiveLine();
  },
);

onMounted(showActiveLine);
</script>

<template>
  <div ref="stage" class="karaoke-lyrics">
    <ol aria-label="Lyrics">
      <li
        v-for="(cue, index) in cues"
        :key="cue.id"
        :data-place="describePlace(index)"
        :aria-current="index === activeIndex ? 'true' : undefined"
      >
        <SpokenPhrase :text="cue.text" :words="words[index] ?? []" />
      </li>
    </ol>
  </div>
</template>

<style src="./karaoke-lyrics.css"></style>
