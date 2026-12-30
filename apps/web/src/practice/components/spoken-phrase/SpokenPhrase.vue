<script setup lang="ts">
import { computed } from 'vue';
import { markMatchedWords, type WordResult } from '../../models/word-match';
import { MarkedLetters } from '../marked-letters';

const props = defineProps<{ text: string; words: WordResult[] }>();

const parts = computed(() => markMatchedWords(props.text, props.words));
</script>

<template>
  <p class="spoken-phrase">
    <template v-for="(part, index) in parts" :key="index">
      <MarkedLetters v-if="part.letters" class="spoken-phrase-partial" :parts="part.letters" />
      <span v-else :class="{ 'spoken-phrase-matched': part.matched }" v-text="part.text" />
    </template>
  </p>
</template>

<style src="./spoken-phrase.css"></style>
