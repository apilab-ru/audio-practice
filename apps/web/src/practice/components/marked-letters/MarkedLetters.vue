<script setup lang="ts">
import type { LetterPart } from '../../models/letter-match';

defineProps<{ parts: LetterPart[] }>();
</script>

<template>
  <span>
    <span
      v-for="(part, index) in parts"
      :key="index"
      :data-letters="part.matched ? 'matched' : 'wrong'"
      v-text="part.text"
    />
  </span>
</template>
