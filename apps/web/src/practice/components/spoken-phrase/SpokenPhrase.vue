<script setup lang="ts">
import { computed } from 'vue';
import { markMatchedWords, type WordResult } from '../../models/word-match';

const props = defineProps<{ text: string; words: WordResult[] }>();

const parts = computed(() => markMatchedWords(props.text, props.words));
</script>

<template>
  <p class="spoken-phrase">
    <span
      v-for="(part, index) in parts"
      :key="index"
      :class="{ 'spoken-phrase-matched': part.matched }"
      v-text="part.text"
    />
  </p>
</template>

<style src="./spoken-phrase.css"></style>
