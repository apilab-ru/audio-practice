<script setup lang="ts">
import { ref, watch } from 'vue';
import { AppIcon } from '../../../shared/components/app-icon';
import type { SavedLesson } from '../../models/offline-lesson';

const props = defineProps<{
  saved?: SavedLesson;
  busy: boolean;
  error: string;
  downloadable: boolean;
}>();
defineEmits<{ save: []; remove: [] }>();

const audioUrl = ref('');

watch(
  () => props.saved?.audio,
  (audio, _, onCleanup): void => {
    audioUrl.value = '';

    if (!audio) return;

    const url = URL.createObjectURL(audio);
    audioUrl.value = url;
    onCleanup((): void => URL.revokeObjectURL(url));
  },
  { immediate: true },
);
</script>

<template>
  <section class="practice-panel offline-recording" aria-labelledby="offline-recording-heading">
    <h2 id="offline-recording-heading">Offline playback</h2>
    <p v-if="busy" role="status">Updating offline download…</p>
    <p v-else-if="saved?.ready" role="status">Ready offline</p>
    <p v-else-if="saved" role="status">The saved recording is missing. Download it again.</p>
    <p v-if="error" role="alert">{{ error }}</p>

    <template v-if="saved?.ready && audioUrl">
      <audio :src="audioUrl" controls aria-label="Saved recording"></audio>
      <ol class="offline-cues" aria-label="Timed phrases">
        <li v-for="cue in saved.lesson.cues" :key="cue.id">{{ cue.text }}</li>
      </ol>
    </template>

    <button
      v-if="downloadable && !saved?.ready"
      class="practice-button"
      type="button"
      :disabled="busy"
      @click="$emit('save')"
    >
      <AppIcon name="download" />
      {{ saved || error ? 'Retry download' : 'Download for offline' }}
    </button>
    <button
      v-if="saved"
      class="practice-button"
      type="button"
      :disabled="busy"
      @click="$emit('remove')"
    >
      Remove download
    </button>
  </section>
</template>

<style src="./offline-recording.css"></style>
