<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { AppNavigation } from '../../../shared/components/app-navigation';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton';
import { SpokenPhrase } from '../../components/spoken-phrase';
import { WordResults } from '../../components/word-results';
import { useShadowPractice, type PracticePhase } from '../../composables/use-shadow-practice';
import { useWordClips, type ClipId } from '../../composables/use-word-clips';

const STATUS: Record<PracticePhase, string> = {
  ready: 'Listen to the phrase, then repeat it.',
  switching: 'Getting the sound ready…',
  playing: 'Listen…',
  opening: 'Wait for the microphone to be ready…',
  recording: 'Your turn. Repeat the phrase, then press OK.',
  checking: 'Checking your words…',
  result: 'Compare your words with the phrase.',
  retry: 'Try the phrase again.',
};

const NO_CLIPS: readonly ClipId[] = [];

const route = useRoute();
const router = useRouter();
const songId = String(route.params.songId ?? '');
const requestedCueId = route.query.cue ? String(route.query.cue) : undefined;
const fromDownloadsPage = computed(() => route.query.returnTo === 'downloads');
const songLink = computed(() => ({ name: 'song', params: { songId }, query: route.query }));
const backLink = computed(() => {
  if (fromDownloadsPage.value) return { name: 'downloads', query: { song: songId } };

  if (route.query.returnTo === 'catalog') {
    return { name: 'catalog', query: { ...route.query, returnTo: undefined, cue: undefined } };
  }

  return songLink.value;
});
const player = ref<HTMLAudioElement>();
const actions = ref<HTMLElement>();
const {
  lesson,
  lessonState,
  recognizerState,
  audioUrl,
  cues,
  cue,
  cueIndex,
  isLastCue,
  phase,
  problem,
  progressSaved,
  cueAttempts,
  latestAttempt,
  spokenWords,
  sound,
  prepareRecognizer,
  practice,
  finish,
  openCue,
} = useShadowPractice(songId, player, requestedCueId);

// The list follows the words of the phrase. Ignore it when the two do not fit.
const clipIds = computed(() => {
  const clips = lesson.value?.wordClips?.[cue.value?.id ?? ''];
  const words = latestAttempt.value?.words.filter(({ expected }) => expected !== undefined);

  return phase.value === 'result' && clips && clips.length === words?.length ? clips : NO_CLIPS;
});
const { playable, play: playWord } = useWordClips(clipIds, sound);

const canStart = computed(() => recognizerState.value === 'ready');
const isWaiting = computed(() => ['ready', 'result', 'retry'].includes(phase.value));
const primaryLabel = computed(() => {
  if (!isWaiting.value) return 'OK';

  return phase.value === 'ready' ? 'Listen and repeat' : 'Try again';
});
const primaryEnabled = computed(() =>
  isWaiting.value ? canStart.value : phase.value === 'recording',
);

/** Start the phrase, record another attempt, or end the recording. */
function pressPrimary(): void {
  if (isWaiting.value) {
    void practice(phase.value === 'ready');
  } else {
    finish();
  }
}

/** Handle desktop keyboard shortcuts for practice actions. */
function handleKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;

  if (event.key === 'Escape') {
    event.preventDefault();
    void router.push(backLink.value);

    return;
  }

  if (target?.closest('input, textarea, select')) return;

  if (event.code === 'Space' && !target?.closest('button, a')) {
    if (!primaryEnabled.value) return;

    event.preventDefault();
    pressPrimary();
  } else if ((event.key === 'r' || event.key === 'R') && canStart.value) {
    event.preventDefault();
    void practice(true);
  } else if (event.key === 'ArrowRight' && !isLastCue.value) {
    event.preventDefault();
    openCue(cueIndex.value + 1);
  }
}

// The address names a phrase only for opening it. A reload then returns to the latest phrase.
onMounted((): void => {
  if (requestedCueId) void router.replace({ query: { ...route.query, cue: undefined } });

  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount((): void => {
  window.removeEventListener('keydown', handleKeydown);
});

// The pressed button can disappear. Move focus to the next action so that keyboard use continues.
watch(phase, async (): Promise<void> => {
  const hadFocus = actions.value?.contains(document.activeElement);
  await nextTick();

  if (hadFocus && !actions.value?.contains(document.activeElement)) {
    actions.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }
});
</script>

<template>
  <main class="practice-page shadow-practice">
    <header class="shadow-practice-header">
      <RouterLink
        class="practice-button shadow-practice-back"
        :to="backLink"
        :aria-label="fromDownloadsPage ? 'Back to downloads' : 'Back to song'"
      >
        <AppIcon name="arrow-left" />
        <kbd class="shadow-practice-key" aria-hidden="true">Esc</kbd>
      </RouterLink>
      <div>
        <h1>Shadow and Repeat</h1>
        <p v-if="lesson">{{ lesson.title }} · {{ lesson.artist }}</p>
      </div>
    </header>

    <LoadingSkeleton
      v-if="lessonState === 'loading'"
      class="practice-panel"
      layout="panel"
      label="Opening lesson…"
    />
    <div v-else-if="lessonState === 'missing'" class="practice-panel shadow-practice-panel">
      <p>Download this lesson before you practice.</p>
      <RouterLink class="practice-button" :to="songLink">Open song details</RouterLink>
    </div>

    <template v-else-if="cue">
      <audio ref="player" :src="audioUrl" preload="auto"></audio>

      <div class="shadow-practice-card">
        <section
          class="practice-panel shadow-practice-panel"
          :class="{ 'shadow-practice-panel-result': latestAttempt && phase === 'result' }"
          aria-labelledby="phrase-heading"
        >
          <div class="shadow-practice-progress-block">
            <h2 id="phrase-heading">Phrase {{ cueIndex + 1 }} of {{ cues.length }}</h2>
            <div class="shadow-practice-progress" aria-hidden="true">
              <span :style="{ width: `${((cueIndex + 1) / cues.length) * 100}%` }" />
            </div>
          </div>
          <div class="shadow-practice-body">
            <SpokenPhrase :text="cue.text" :words="spokenWords" />
            <p v-if="canStart" class="shadow-practice-status" role="status">{{ STATUS[phase] }}</p>
            <p v-if="problem" role="alert">{{ problem }}</p>
          </div>
        </section>

        <section
          v-if="latestAttempt && phase === 'result'"
          class="practice-panel shadow-practice-panel shadow-practice-result"
          aria-labelledby="result-heading"
        >
          <h2 id="result-heading">Word matching</h2>
          <WordResults :words="latestAttempt.words" :playable="playable" @play="playWord" />
          <p class="shadow-practice-note">
            Attempts for this phrase: {{ cueAttempts.length }}. Recognition can mishear words.
          </p>
        </section>

        <div
          v-if="!canStart"
          class="practice-panel shadow-practice-panel shadow-practice-recognition"
        >
          <p v-if="recognizerState === 'loading'" class="shadow-practice-status" role="status">
            Getting speech recognition ready…
          </p>
          <template v-else>
            <p role="alert">Speech recognition could not be loaded. Check your connection.</p>
            <button class="practice-button" type="button" @click="prepareRecognizer">
              Load speech recognition
            </button>
          </template>
        </div>

        <p v-if="!progressSaved" class="practice-panel" role="alert">
          Progress is not being saved in this browser.
        </p>

        <div
          ref="actions"
          class="shadow-practice-actions"
          role="group"
          aria-label="Practice controls"
        >
          <button
            class="practice-button practice-button-primary shadow-practice-primary"
            type="button"
            :disabled="!primaryEnabled"
            @click="pressPrimary"
          >
            <span>{{ primaryLabel }}</span>
            <kbd class="shadow-practice-key" aria-hidden="true">Space</kbd>
          </button>
          <button
            class="practice-button"
            type="button"
            :disabled="!canStart"
            @click="practice(true)"
          >
            <span>Replay phrase</span>
            <kbd class="shadow-practice-key" aria-hidden="true">R</kbd>
          </button>
          <button
            v-if="!isLastCue"
            class="practice-button"
            type="button"
            @click="openCue(cueIndex + 1)"
          >
            <span>{{ phase === 'result' ? 'Next phrase' : 'Skip' }}</span>
            <kbd class="shadow-practice-key" aria-hidden="true">→</kbd>
          </button>
          <button
            v-else-if="cues.length > 1"
            class="practice-button"
            type="button"
            @click="openCue(0)"
          >
            Start over
          </button>
        </div>
      </div>
    </template>
  </main>
  <AppNavigation class="shadow-practice-nav" />
</template>

<style src="./practice-page.css"></style>
