<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { isCatalogPreviewEnabled } from '../../api/catalog-config';
import { AppIcon } from '../app-icon';

const preview = isCatalogPreviewEnabled();
</script>

<template>
  <nav class="app-navigation" aria-label="Main navigation">
    <RouterLink :to="{ name: 'catalog' }">
      <AppIcon name="search" />
      Catalog
    </RouterLink>
    <button v-if="preview" type="button" disabled>
      <AppIcon name="download" />
      Downloads
    </button>
    <RouterLink v-else :to="{ name: 'downloads' }">
      <AppIcon name="download" />
      Downloads
    </RouterLink>
    <button v-if="preview" type="button" disabled>
      <AppIcon name="upload-cloud" />
      Uploads
    </button>
    <RouterLink v-else :to="{ name: 'uploads' }">
      <AppIcon name="upload-cloud" />
      Uploads
    </RouterLink>
  </nav>
</template>

<style src="./app-navigation.css"></style>
