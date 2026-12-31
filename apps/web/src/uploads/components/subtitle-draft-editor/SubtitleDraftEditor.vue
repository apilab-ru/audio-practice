<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { getSubtitleDraft, subtitleDraftUrl } from '../../api/uploads-client';
import type {
  SubtitleDraftEditorEmits,
  SubtitleDraftEditorProps,
} from './subtitle-draft-editor.models';

const props = defineProps<SubtitleDraftEditorProps>();
const emit = defineEmits<SubtitleDraftEditorEmits>();

const text = ref('');
const loading = ref(true);
const error = ref('');

/** Fill the text area with the stored draft. */
async function loadDraft(): Promise<void> {
  loading.value = true;
  error.value = '';

  try {
    text.value = await getSubtitleDraft(props.uploadId);
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : 'The draft could not be loaded.';
  } finally {
    loading.value = false;
  }
}

/** Submit the edited text as an SRT file. */
function submitDraft(): void {
  const data = new FormData();
  data.set('file', new Blob([text.value], { type: 'application/x-subrip' }), 'subtitle-draft.srt');
  emit('submit', data);
}

onMounted((): void => {
  void loadDraft();
});
</script>

<template>
  <LoadingSkeleton
    v-if="loading"
    class="subtitle-draft-skeleton"
    layout="editor"
    label="Loading subtitle draft…"
  />
  <template v-else-if="error">
    <p class="upload-error" role="alert">{{ error }}</p>
    <button class="practice-button" type="button" @click="loadDraft">Load draft again</button>
  </template>
  <form v-else class="uploads-form" @submit.prevent="submitDraft">
    <p role="status">Review the words and timing before submitting. The draft may miss lines.</p>
    <label>
      Subtitle draft
      <textarea v-model="text" class="subtitle-draft-text" rows="16" spellcheck="true" required />
    </label>
    <button class="practice-button" type="submit" :disabled="busy">Submit draft</button>
    <a class="practice-button" :href="subtitleDraftUrl(uploadId)" download="subtitle-draft.srt">
      Download draft SRT
    </a>
  </form>
</template>

<style src="./subtitle-draft-editor.css"></style>
