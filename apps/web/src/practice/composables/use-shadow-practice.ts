import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import { openSavedLesson } from '../../offline/api/offline-library';
import type { OfflineLesson } from '../../offline/models/offline-lesson';
import { createMicrophone, type Microphone } from '../../speech/microphone';
import { createSpeechRecognizer } from '../../speech/speech-recognizer';
import { playCue } from '../audio/cue-player';
import { recordPhrase } from '../audio/phrase-recorder';
import type { PracticeAttempt } from '../models/practice-attempt';
import { matchWords } from '../models/word-match';
import { loadProgress, saveAttempt, saveCurrentCue } from '../storage/practice-progress';

export type LessonState = 'loading' | 'ready' | 'missing';
export type RecognizerState = 'loading' | 'ready' | 'failed';
export type PracticePhase =
  | 'ready'
  | 'playing'
  | 'opening'
  | 'recording'
  | 'checking'
  | 'result'
  | 'retry';

type LessonCue = OfflineLesson['cues'][number];

interface ShadowPractice {
  lesson: Ref<OfflineLesson | undefined>;
  lessonState: Ref<LessonState>;
  recognizerState: Ref<RecognizerState>;
  audioUrl: Ref<string>;
  cues: ComputedRef<LessonCue[]>;
  cue: ComputedRef<LessonCue | undefined>;
  cueIndex: Ref<number>;
  isLastCue: ComputedRef<boolean>;
  phase: Ref<PracticePhase>;
  problem: Ref<string>;
  progressSaved: Ref<boolean>;
  cueAttempts: ComputedRef<PracticeAttempt[]>;
  latestAttempt: ComputedRef<PracticeAttempt | undefined>;
  prepareRecognizer: () => Promise<void>;
  practice: (withPlayback: boolean) => Promise<void>;
  finish: () => void;
  openCue: (index: number) => void;
}

/** Read the message of a failure. */
function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong. Try again.';
}

/** Run Shadow and Repeat for a saved lesson. */
export function useShadowPractice(
  songId: string,
  player: Ref<HTMLAudioElement | undefined>,
): ShadowPractice {
  const lesson = ref<OfflineLesson>();
  const lessonState = ref<LessonState>('loading');
  const recognizerState = ref<RecognizerState>('loading');
  const audioUrl = ref('');
  const cueIndex = ref(0);
  const phase = ref<PracticePhase>('ready');
  const problem = ref('');
  const progressSaved = ref(true);
  const attempts = ref<PracticeAttempt[]>([]);
  const cues = computed(() => lesson.value?.cues ?? []);
  const cue = computed(() => cues.value[cueIndex.value]);
  const isLastCue = computed(() => cueIndex.value >= cues.value.length - 1);
  const cueAttempts = computed(() => attempts.value.filter(({ cueId }) => cueId === cue.value?.id));
  const latestAttempt = computed(() => cueAttempts.value.at(-1));

  const recognizer = createSpeechRecognizer();
  let microphone: Microphone | undefined;
  let round: AbortController | undefined;
  let finishRecording: (() => void) | undefined;
  let disposed = false;

  /** Keep practice available when the browser refuses to store progress. */
  async function store(write: Promise<void>): Promise<void> {
    try {
      await write;
    } catch {
      progressSaved.value = false;
    }
  }

  /** Open the saved copy and return to the last cue. */
  async function openLesson(): Promise<void> {
    const saved = await openSavedLesson(songId).catch((): undefined => undefined);

    if (disposed) return;

    if (!saved?.audio || !saved.lesson.cues.length) {
      lessonState.value = 'missing';

      return;
    }

    try {
      const progress = await loadProgress(songId);
      attempts.value = progress.attempts;
      cueIndex.value = Math.max(
        0,
        saved.lesson.cues.findIndex(({ id }) => id === progress.cueId),
      );
    } catch {
      progressSaved.value = false;
    }

    if (disposed) return;

    lesson.value = saved.lesson;
    audioUrl.value = URL.createObjectURL(saved.audio);
    phase.value = latestAttempt.value ? 'result' : 'ready';
    lessonState.value = 'ready';
    void prepareRecognizer();
  }

  /** Load the speech model before the first phrase. */
  async function prepareRecognizer(): Promise<void> {
    recognizerState.value = 'loading';

    try {
      await recognizer.prepare();
      recognizerState.value = 'ready';
    } catch {
      recognizerState.value = 'failed';
    }
  }

  /** Stop playback, recording and recognition of the current round. */
  function cancelRound(): void {
    round?.abort();
    round = undefined;
    finishRecording = undefined;
  }

  /** Record a phrase, with the original played first when requested. Call this during a tap. */
  async function practice(withPlayback: boolean): Promise<void> {
    const target = cue.value;

    if (!target || !player.value) return;

    cancelRound();
    const current = new AbortController();
    const { signal } = current;
    round = current;
    problem.value = '';

    try {
      microphone ??= createMicrophone();
      microphone.wake();

      if (withPlayback) {
        phase.value = 'playing';
        await playCue(player.value, target, signal);
      }

      phase.value = 'opening';
      const { samples, sampleRate } = await recordPhrase(microphone, signal, (finish): void => {
        finishRecording = finish;
        phase.value = 'recording';
      });
      signal.throwIfAborted();
      finishRecording = undefined;
      phase.value = 'checking';
      const transcript = samples.length
        ? (await recognizer.recognize(samples, sampleRate)).text.trim()
        : '';
      signal.throwIfAborted();

      if (!transcript) {
        throw new Error('No words were recognized. Move closer to the microphone and try again.');
      }

      const attempt: PracticeAttempt = {
        id: crypto.randomUUID(),
        songId,
        cueId: target.id,
        mode: 'shadow',
        transcript,
        words: matchWords(target.text, transcript),
        attemptedAt: new Date().toISOString(),
      };
      attempts.value.push(attempt);
      phase.value = 'result';
      await store(saveAttempt(attempt));
    } catch (cause) {
      if (signal.aborted) return;

      finishRecording = undefined;
      problem.value = describe(cause);
      phase.value = 'retry';
    }
  }

  /** End the recording and check the audio captured so far. */
  function finish(): void {
    finishRecording?.();
  }

  /** Move to another cue and remember it. */
  function openCue(index: number): void {
    const target = cues.value[index];

    if (!target) return;

    cancelRound();
    problem.value = '';
    cueIndex.value = index;
    phase.value = latestAttempt.value ? 'result' : 'ready';
    void store(saveCurrentCue(songId, target.id));
  }

  /** Release the microphone when the page is hidden, because phones stop capture there. */
  function pauseWhenHidden(): void {
    const active = ['playing', 'opening', 'recording'].includes(phase.value);

    if (document.visibilityState !== 'hidden' || !active) return;

    cancelRound();
    problem.value = 'Practice paused while the app was in the background.';
    phase.value = 'retry';
  }

  onMounted((): void => {
    document.addEventListener('visibilitychange', pauseWhenHidden);
    void openLesson();
  });

  onUnmounted((): void => {
    disposed = true;
    document.removeEventListener('visibilitychange', pauseWhenHidden);
    cancelRound();
    microphone?.close();
    recognizer.close();
    URL.revokeObjectURL(audioUrl.value);
  });

  return {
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
    prepareRecognizer,
    practice,
    finish,
    openCue,
  };
}
