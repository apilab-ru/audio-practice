<script setup lang="ts">
import type { MarkedLettersProps } from './marked-letters.models';

defineProps<MarkedLettersProps>();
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
