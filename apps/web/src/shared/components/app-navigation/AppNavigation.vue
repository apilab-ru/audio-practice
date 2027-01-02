<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { isCatalogPreviewEnabled } from '../../api/catalog-config';
import { AppIcon } from '../app-icon';

const preview = isCatalogPreviewEnabled();
</script>

<template>
  <nav class="app-navigation" aria-label="Main navigation">
    <div class="app-navigation-brand" aria-hidden="true">
      <span class="app-navigation-brand-icon">
        <AppIcon name="audio-lines" />
      </span>
      <span class="app-navigation-brand-name">Audio Practice</span>
    </div>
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
    <RouterLink :to="{ name: 'settings' }">
      <AppIcon name="settings" />
      Settings
    </RouterLink>
    <div v-if="$slots.footer" class="app-navigation-footer">
      <slot name="footer" />
    </div>
  </nav>
</template>

<style src="./app-navigation.css"></style>
