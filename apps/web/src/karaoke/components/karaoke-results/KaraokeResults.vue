<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { SpokenPhrase } from '../../../practice/components/spoken-phrase';
import { countWords, listHardWords } from '../../models/karaoke-score';
import type { KaraokeResultsProps } from './karaoke-results.models';

const HARD_WORD_LIMIT = 12;

const props = defineProps<KaraokeResultsProps>();

const route = useRoute();
const allWords = computed(() => props.lines.flatMap(({ words }) => words));
const counts = computed(() => countWords(allWords.value));
const percent = computed(() =>
  Math.round((counts.value.matched / Math.max(1, counts.value.total)) * 100),
);
const hardWords = computed(() => listHardWords(allWords.value).slice(0, HARD_WORD_LIMIT));
const lineResults = computed(() =>
  props.lines.map((line) => ({ ...line, counts: countWords(line.words) })),
);
</script>

<template>
  <div class="karaoke-results">
    <section class="practice-panel karaoke-results-total" aria-labelledby="karaoke-result">
      <h2 id="karaoke-result" tabindex="-1">Your result</h2>
      <p class="karaoke-results-percent">{{ percent }}%</p>
      <p>{{ counts.matched }} of {{ counts.total }} words matched</p>
      <dl>
        <div data-kind="match">
          <dt>Matched</dt>
          <dd>{{ counts.matched }}</dd>
        </div>
        <div data-kind="different">
          <dt>Heard differently</dt>
          <dd>{{ counts.different }}</dd>
        </div>
        <div>
          <dt>Missing</dt>
          <dd>{{ counts.missing }}</dd>
        </div>
      </dl>
      <p v-if="uncheckedCount" role="alert">
        Lines that could not be checked and are not counted: {{ uncheckedCount }}.
      </p>
      <p class="karaoke-results-note">Recognition can mishear words that you sing.</p>
    </section>

    <section v-if="hardWords.length" class="practice-panel" aria-labelledby="karaoke-words">
      <h2 id="karaoke-words">Words to practice</h2>
      <ul class="karaoke-results-words" aria-labelledby="karaoke-words">
        <li v-for="word in hardWords" :key="word.text">
          <strong>{{ word.text }}</strong>
          <span>{{ word.matched }} of {{ word.total }}</span>
        </li>
      </ul>
    </section>

    <section class="practice-panel" aria-labelledby="karaoke-lines">
      <h2 id="karaoke-lines">Lines</h2>
      <p class="karaoke-results-note">Select a line to practice it in Shadow and Repeat.</p>
      <ol class="karaoke-results-lines" aria-labelledby="karaoke-lines">
        <li v-for="line in lineResults" :key="line.cueId">
          <RouterLink
            :to="{
              name: 'practice',
              params: { songId },
              query: { ...route.query, cue: line.cueId },
            }"
          >
            <SpokenPhrase :text="line.text" :words="line.words" />
            <span class="karaoke-results-count">
              {{ line.counts.matched }} of {{ line.counts.total }}
            </span>
          </RouterLink>
        </li>
      </ol>
    </section>
  </div>
</template>

<style src="./karaoke-results.css"></style>
