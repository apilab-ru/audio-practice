<script setup lang="ts">
import arrowLeft from '../../assets/icons/arrow-left.svg';
import audioLines from '../../assets/icons/audio-lines.svg';
import captions from '../../assets/icons/captions.svg';
import check from '../../assets/icons/check.svg';
import chevronDown from '../../assets/icons/chevron-down.svg';
import chevronRight from '../../assets/icons/chevron-right.svg';
import download from '../../assets/icons/download.svg';
import languages from '../../assets/icons/languages.svg';
import mic from '../../assets/icons/mic.svg';
import search from '../../assets/icons/search.svg';
import settings from '../../assets/icons/settings.svg';
import uploadCloud from '../../assets/icons/upload-cloud.svg';
import volume from '../../assets/icons/volume.svg';
import type { AppIconProps, IconName } from './app-icon.models';

const icons: Record<IconName, string> = {
  'arrow-left': arrowLeft,
  'audio-lines': audioLines,
  captions,
  check,
  'chevron-down': chevronDown,
  'chevron-right': chevronRight,
  download,
  languages,
  mic,
  search,
  settings,
  'upload-cloud': uploadCloud,
  volume,
};

defineProps<AppIconProps>();
</script>

<template>
  <span
    class="app-icon"
    aria-hidden="true"
    :style="{ maskImage: `url(${JSON.stringify(icons[name])})` }"
  />
</template>

<style src="./app-icon.css"></style>
