<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatSongDuration } from '../../../catalog/models/catalog-song';
import type { SongPositionEmits, SongPositionProps } from './song-position.models';

const KEY_STEPS_MS: Record<string, number> = {
  ArrowLeft: -5_000,
  ArrowDown: -5_000,
  ArrowRight: 5_000,
  ArrowUp: 5_000,
};

const props = defineProps<SongPositionProps>();
const emit = defineEmits<SongPositionEmits>();

/** Position under the finger. The song moves there after the drag ends. */
const draggedMs = ref<number>();
const shownMs = computed(() =>
  Math.min(props.durationMs, Math.max(0, draggedMs.value ?? props.positionMs)),
);
const shownTime = computed(() => formatSongDuration(shownMs.value));
const duration = computed(() => formatSongDuration(props.durationMs));

/** Follow the finger without moving the song. */
function drag(event: Event): void {
  draggedMs.value = (event.target as HTMLInputElement).valueAsNumber;
}

/** Move the song. Browsers report the end of a drag with different events. */
function drop(): void {
  if (draggedMs.value === undefined) return;

  emit('seek', draggedMs.value);
  draggedMs.value = undefined;
}

/** Forget a drag that the browser turned into another gesture. */
function cancelDrag(): void {
  draggedMs.value = undefined;
}

/** Move by a useful step instead of the smallest one. */
function seekWithKey(event: KeyboardEvent): void {
  const step = KEY_STEPS_MS[event.key];

  if (!step) return;

  event.preventDefault();
  emit('seek', props.positionMs + step);
}
</script>

<template>
  <div class="song-position">
    <input
      type="range"
      min="0"
      step="any"
      aria-label="Song position"
      :aria-valuetext="`${shownTime} of ${duration}`"
      :max="durationMs"
      :value="shownMs"
      :disabled="disabled"
      :style="{ '--song-progress': `${(shownMs / durationMs) * 100}%` }"
      @input="drag"
      @change="drop"
      @pointerup="drop"
      @blur="drop"
      @pointercancel="cancelDrag"
      @keydown="seekWithKey"
    />
    <div class="song-position-times" aria-hidden="true">
      <span>{{ shownTime }}</span>
      <span>{{ duration }}</span>
    </div>
  </div>
</template>

<style src="./song-position.css"></style>
