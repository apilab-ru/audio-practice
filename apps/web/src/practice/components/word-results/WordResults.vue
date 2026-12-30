<script setup lang="ts">
import { computed } from 'vue';
import type { WordResult, WordResultKind } from '../../models/word-match';

const props = defineProps<{ words: WordResult[] }>();

const LABELS: Record<WordResultKind, string> = {
  match: 'matched',
  missing: 'missing',
  unexpected: 'extra word',
  different: 'heard',
};

const expectedCount = computed(() => props.words.filter(({ expected }) => expected).length);
const matchCount = computed(() => props.words.filter(({ kind }) => kind === 'match').length);
</script>

<template>
  <div class="word-results">
    <p class="word-results-summary">{{ matchCount }} of {{ expectedCount }} words matched</p>
    <ul class="word-results-list" aria-label="Word matching">
      <li v-for="(word, index) in words" :key="index" :data-kind="word.kind">
        <span class="word-results-word">{{ word.expected ?? word.heard }}</span>
        <span class="word-results-label">
          {{ LABELS[word.kind] }}
          <template v-if="word.kind === 'different'">“{{ word.heard }}”</template>
        </span>
      </li>
    </ul>
  </div>
</template>

<style src="./word-results.css"></style>
