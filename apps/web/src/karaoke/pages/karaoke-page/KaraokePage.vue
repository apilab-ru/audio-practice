<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { KaraokeLyrics } from '../../components/karaoke-lyrics';
import { KaraokeResults } from '../../components/karaoke-results';
import { SongPosition } from '../../components/song-position';
import { useKaraoke, type KaraokePhase } from '../../composables/use-karaoke';

const PRIMARY_LABELS: Record<KaraokePhase, string> = {
  ready: 'Start singing',
  opening: 'Opening the microphone…',
  singing: 'Pause',
  paused: 'Continue',
  checking: 'Checking your words…',
  result: 'Sing again',
};

const route = useRoute();
const router = useRouter();
const songId = String(route.params.songId ?? '');
const fromDownloadsPage = computed(() => route.query.returnTo === 'downloads');
const backLink = computed(() => {
  if (fromDownloadsPage.value) return { name: 'downloads', query: { song: songId } };

  if (route.query.returnTo === 'catalog') {
    return { name: 'catalog', query: { ...route.query, returnTo: undefined } };
  }

  return { name: 'song', params: { songId }, query: route.query };
});
const page = ref<HTMLElement>();
const player = ref<HTMLAudioElement>();
const {
  lesson,
  lessonState,
  recognizerState,
  audioUrl,
  phase,
  problem,
  activeIndex,
  positionMs,
  words,
  lines,
  uncheckedCount,
  prepareRecognizer,
  sing,
  pause,
  finish,
  seek,
} = useKaraoke(songId, player);

const primaryEnabled = computed(
  () =>
    recognizerState.value === 'ready' && phase.value !== 'opening' && phase.value !== 'checking',
);
const canFinish = computed(() => phase.value === 'singing' || phase.value === 'paused');

/** Start, pause or continue the song. */
function pressPrimary(): void {
  if (phase.value === 'singing') {
    pause();
  } else {
    void sing();
  }
}

/** Pause the session when a headset button or a call stops the player. */
function followPlayer(): void {
  if (player.value?.paused && !player.value.ended && phase.value === 'singing') pause();
}

/** Handle desktop keyboard shortcuts for navigation and playback. */
function handleKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;

  if (event.key === 'Escape') {
    event.preventDefault();
    void router.push(backLink.value);

    return;
  }

  if (target?.closest('input:not([type="range"]), textarea, select, button, a')) return;

  if (event.code === 'Space') {
    if (!primaryEnabled.value) return;

    event.preventDefault();
    pressPrimary();
  }
}

onMounted((): void => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount((): void => {
  window.removeEventListener('keydown', handleKeydown);
});

// The result replaces the lyrics. Move focus there so that it is read first.
watch(phase, async (current): Promise<void> => {
  if (current !== 'result') return;

  await nextTick();
  window.scrollTo({ top: 0, behavior: 'instant' });
  page.value?.querySelector<HTMLElement>('#karaoke-result')?.focus({ preventScroll: true });
});
</script>

<template>
  <main ref="page" class="practice-page karaoke" :data-phase="phase">
    <header class="karaoke-header">
      <RouterLink
        class="practice-button karaoke-back"
        :to="backLink"
        :aria-label="fromDownloadsPage ? 'Back to downloads' : 'Back to song'"
      >
        <AppIcon name="arrow-left" />
        <kbd class="karaoke-key" aria-hidden="true">Esc</kbd>
      </RouterLink>
      <div>
        <h1>Karaoke</h1>
        <p v-if="lesson">{{ lesson.title }} · {{ lesson.artist }}</p>
      </div>
    </header>

    <LoadingSkeleton
      v-if="lessonState === 'loading'"
      class="practice-panel"
      layout="lyrics"
      label="Opening song…"
    />
    <div v-else-if="lessonState === 'missing'" class="practice-panel karaoke-missing">
      <p>Download this song before you sing.</p>
      <RouterLink class="practice-button" :to="backLink">Open song details</RouterLink>
    </div>

    <template v-else-if="lesson">
      <audio
        ref="player"
        :src="audioUrl"
        preload="auto"
        @pause="followPlayer"
        @ended="finish"
      ></audio>

      <KaraokeResults
        v-if="phase === 'result'"
        :song-id="songId"
        :lines="lines"
        :unchecked-count="uncheckedCount"
      />
      <KaraokeLyrics v-else :cues="lesson.cues" :words="words" :active-index="activeIndex" />

      <div class="karaoke-controls">
        <p v-if="problem" role="alert">{{ problem }}</p>
        <p v-if="phase === 'ready'">
          Use headphones. Without them the microphone also hears the singer.
        </p>
        <LoadingSkeleton
          v-if="recognizerState === 'loading'"
          class="karaoke-loading"
          layout="line"
          label="Getting speech recognition ready…"
        />
        <template v-else-if="recognizerState === 'failed'">
          <p role="alert">Speech recognition could not be loaded. Check your connection.</p>
          <button class="practice-button" type="button" @click="prepareRecognizer">
            Load speech recognition
          </button>
        </template>

        <SongPosition
          v-if="phase !== 'ready' && phase !== 'result'"
          :position-ms="positionMs"
          :duration-ms="lesson.durationMs"
          :disabled="!canFinish"
          @seek="seek"
        />
        <div class="karaoke-actions" role="group" aria-label="Karaoke controls">
          <button
            class="practice-button practice-button-primary"
            type="button"
            :disabled="!primaryEnabled"
            @click="pressPrimary"
          >
            <AppIcon v-if="phase === 'ready'" name="mic" />
            <span>{{ PRIMARY_LABELS[phase] }}</span>
            <kbd class="karaoke-key" aria-hidden="true">Space</kbd>
          </button>
          <button v-if="canFinish" class="practice-button" type="button" @click="finish">
            Finish
          </button>
        </div>
      </div>
    </template>
  </main>
</template>

<style src="./karaoke-page.css"></style>
