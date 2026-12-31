<script setup lang="ts">
import { computed } from 'vue';
import { matchLetters, type LetterMatch } from '../../models/letter-match';
import type { WordResult, WordResultKind } from '../../models/word-match';
import { MarkedLetters } from '../marked-letters';
import type { WordResultsProps } from './word-results.models';

const props = defineProps<WordResultsProps>();

const LABELS: Record<WordResultKind, string> = {
  match: 'matched',
  missing: 'missing',
  unexpected: 'extra word',
  different: 'heard',
};

/** Compare the letters of a word that was heard differently. */
function compareLetters({ kind, expected = '', heard = '' }: WordResult): LetterMatch | undefined {
  return kind === 'different' ? matchLetters(expected, heard) : undefined;
}

// The recognizer returns capitals. Small letters are easier to compare with the phrase.
const items = computed(() =>
  props.words.map((word) => {
    const heard = word.heard?.toLowerCase();

    return { ...word, heard, letters: compareLetters({ ...word, heard }) };
  }),
);
const expectedCount = computed(() => props.words.filter(({ expected }) => expected).length);
const matchCount = computed(() => props.words.filter(({ kind }) => kind === 'match').length);
</script>

<template>
  <div class="word-results">
    <p class="word-results-summary">{{ matchCount }} of {{ expectedCount }} words matched</p>
    <ul class="word-results-list" aria-label="Word matching">
      <li v-for="(word, index) in items" :key="index" :data-kind="word.kind">
        <MarkedLetters
          v-if="word.letters"
          class="word-results-word"
          :parts="word.letters.expected"
        />
        <span v-else class="word-results-word">{{ word.expected ?? word.heard }}</span>
        <span class="word-results-label">
          {{ LABELS[word.kind] }}
          <q v-if="word.kind === 'different'">
            <MarkedLetters v-if="word.letters" :parts="word.letters.heard" />
            <template v-else>{{ word.heard }}</template>
          </q>
        </span>
      </li>
    </ul>
  </div>
</template>

<style src="./word-results.css"></style>
