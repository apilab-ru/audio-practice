<script setup lang="ts">
import { AppIcon } from '../../../shared/components/app-icon';
import type { SavedLesson } from '../../models/offline-lesson';

defineProps<{
  saved?: SavedLesson;
  busy: boolean;
  error: string;
  downloadable: boolean;
}>();
defineEmits<{ save: []; remove: [] }>();
</script>

<template>
  <section class="offline-recording" aria-label="Offline download">
    <button
      v-if="downloadable && !saved?.ready"
      class="practice-button practice-button-primary offline-recording-save"
      type="button"
      :disabled="busy"
      @click="$emit('save')"
    >
      <AppIcon name="download" />
      {{ saved || error ? 'Retry download' : 'Download for offline' }}
    </button>
    <p v-if="error" class="offline-recording-error" role="alert">{{ error }}</p>

    <p v-if="busy" role="status">Updating offline download…</p>
    <p v-else-if="saved?.ready" class="offline-recording-ready" role="status">
      <AppIcon name="check" />
      Ready offline
    </p>
    <p v-else-if="saved" role="status">The saved recording is missing. Download it again.</p>
    <p v-else>Download this lesson to practice it.</p>

    <button
      v-if="saved"
      class="offline-recording-remove"
      type="button"
      :disabled="busy"
      @click="$emit('remove')"
    >
      Remove download
    </button>
  </section>
</template>

<style src="./offline-recording.css"></style>
