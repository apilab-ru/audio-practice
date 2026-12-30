<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { AppIcon } from '../../../shared/components/app-icon';
import { SpokenPhrase } from '../../components/spoken-phrase';
import { WordResults } from '../../components/word-results';
import { useShadowPractice, type PracticePhase } from '../../composables/use-shadow-practice';

const STATUS: Record<PracticePhase, string> = {
  ready: 'Listen to the phrase, then repeat it.',
  playing: 'Listen…',
  opening: 'Opening the microphone…',
  recording: 'Your turn. Repeat the phrase, then press OK.',
  checking: 'Checking your words…',
  result: 'Compare your words with the phrase.',
  retry: 'Try the phrase again.',
};

const route = useRoute();
const songId = String(route.params.songId ?? '');
const songLink = computed(() => ({ name: 'song', params: { songId }, query: route.query }));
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
  prepareRecognizer,
  practice,
  finish,
  openCue,
} = useShadowPractice(songId, player);

const canStart = computed(() => recognizerState.value === 'ready');
const isWaiting = computed(() => ['ready', 'result', 'retry'].includes(phase.value));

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
        :to="songLink"
        aria-label="Back to song"
      >
        <AppIcon name="arrow-left" />
      </RouterLink>
      <div>
        <h1>Shadow and Repeat</h1>
        <p v-if="lesson">{{ lesson.title }} · {{ lesson.artist }}</p>
      </div>
    </header>

    <p v-if="lessonState === 'loading'" class="practice-panel" role="status">Opening lesson…</p>
    <div v-else-if="lessonState === 'missing'" class="practice-panel shadow-practice-panel">
      <p>Download this lesson before you practice.</p>
      <RouterLink class="practice-button" :to="songLink">Open song details</RouterLink>
    </div>

    <template v-else-if="cue">
      <audio ref="player" :src="audioUrl" preload="auto"></audio>

      <section class="practice-panel shadow-practice-panel" aria-labelledby="phrase-heading">
        <h2 id="phrase-heading">Phrase {{ cueIndex + 1 }} of {{ cues.length }}</h2>
        <SpokenPhrase :text="cue.text" :words="spokenWords" />
        <p class="shadow-practice-status" role="status">{{ STATUS[phase] }}</p>
        <p v-if="problem" role="alert">{{ problem }}</p>

        <div ref="actions" class="shadow-practice-actions">
          <button
            v-if="phase === 'recording'"
            class="practice-button shadow-practice-primary"
            type="button"
            @click="finish"
          >
            OK
          </button>
          <template v-if="isWaiting">
            <button
              v-if="phase === 'ready'"
              class="practice-button shadow-practice-primary"
              type="button"
              :disabled="!canStart"
              @click="practice(true)"
            >
              Listen and repeat
            </button>
            <template v-else>
              <button
                class="practice-button shadow-practice-primary"
                type="button"
                :disabled="!canStart"
                @click="practice(false)"
              >
                Try again
              </button>
              <button
                class="practice-button"
                type="button"
                :disabled="!canStart"
                @click="practice(true)"
              >
                Replay phrase
              </button>
            </template>
          </template>
          <button
            v-if="!isLastCue"
            class="practice-button"
            type="button"
            @click="openCue(cueIndex + 1)"
          >
            {{ phase === 'result' ? 'Next phrase' : 'Skip' }}
          </button>
          <button
            v-else-if="cues.length > 1 && isWaiting"
            class="practice-button"
            type="button"
            @click="openCue(0)"
          >
            Start from the first phrase
          </button>
        </div>

        <p v-if="recognizerState === 'loading'">Getting speech recognition ready…</p>
        <template v-else-if="recognizerState === 'failed'">
          <p role="alert">Speech recognition could not be loaded. Check your connection.</p>
          <button class="practice-button" type="button" @click="prepareRecognizer">
            Load speech recognition
          </button>
        </template>
      </section>

      <section
        v-if="latestAttempt && phase === 'result'"
        class="practice-panel shadow-practice-panel"
        aria-labelledby="result-heading"
      >
        <h2 id="result-heading">Word matching</h2>
        <WordResults :words="latestAttempt.words" />
        <p class="shadow-practice-note">
          Attempts for this phrase: {{ cueAttempts.length }}. Recognition can mishear words.
        </p>
      </section>

      <p v-if="!progressSaved" class="practice-panel" role="alert">
        Progress is not being saved in this browser.
      </p>
    </template>
  </main>
</template>

<style src="./practice-page.css"></style>
