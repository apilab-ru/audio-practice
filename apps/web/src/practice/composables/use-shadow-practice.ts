import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import { openSavedLesson } from '../../offline/api/offline-library';
import type { LessonCue, OfflineLesson } from '../../offline/models/offline-lesson';
import { createMicrophone, type Microphone } from '../../speech/microphone';
import { readMicrophonePreference } from '../../speech/microphone-devices';
import { createSpeechRecognizer } from '../../speech/speech-recognizer';
import { playCue, unlockPlayer } from '../audio/cue-player';
import { recordPhrase, type PhraseRecording } from '../audio/phrase-recorder';
import { createSoundRecovery, type SoundReadiness } from '../audio/sound-recovery';
import type { PracticeAttempt } from '../models/practice-attempt';
import { matchWords, type WordResult } from '../models/word-match';
import { loadProgress, saveAttempt, saveCurrentCue } from '../storage/practice-progress';

const LIVE_DECODE_LIMIT_MS = 1_000;
// Wait this long for stereo when the browser does not show the mode of the headphones.
const STEREO_SWITCH_MS = 2_000;
const SEPARATE_INPUT_ADVANCE_MS = 1_000;

export type LessonState = 'loading' | 'ready' | 'missing';
export type RecognizerState = 'loading' | 'ready' | 'failed';
export type PracticePhase =
  | 'ready'
  | 'switching'
  | 'playing'
  | 'opening'
  | 'recording'
  | 'checking'
  | 'result'
  | 'retry';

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
  spokenWords: ComputedRef<WordResult[]>;
  sound: SoundReadiness;
  prepareRecognizer: () => Promise<void>;
  practice: (withPlayback: boolean) => Promise<void>;
  finish: () => void;
  openCue: (index: number) => void;
}

/** Read the message of a failure. */
function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong. Try again.';
}

/** Accept an isolated “of” after “out” while keeping it in the saved result. */
function allowsAutomaticAdvance(words: WordResult[]): boolean {
  const differences = words.filter(({ kind }) => kind !== 'match');

  if (!differences.length) return words.length > 0;

  const [extra] = differences;

  if (
    differences.length !== 1 ||
    extra.kind !== 'unexpected' ||
    extra.heard?.toLowerCase() !== 'of'
  ) {
    return false;
  }

  const index = words.indexOf(extra);

  return words[index - 1]?.expected?.toLowerCase() === 'out' && index < words.length - 1;
}

/** Wait for a period unless the round is cancelled. */
function pause(durationMs: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cancel = (): void => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = window.setTimeout((): void => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, durationMs);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

/** Run Shadow and Repeat for a saved lesson. */
export function useShadowPractice(
  songId: string,
  player: Ref<HTMLAudioElement | undefined>,
  requestedCueId?: string,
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
  const liveWords = ref<WordResult[]>([]);
  const spokenWords = computed(() => {
    if (phase.value === 'result') return latestAttempt.value?.words ?? [];

    return phase.value === 'recording' || phase.value === 'checking' ? liveWords.value : [];
  });

  const recognizer = createSpeechRecognizer();
  const sound = createSoundRecovery();
  let microphone: Microphone | undefined;
  let round: AbortController | undefined;
  let finishRecording: (() => void) | undefined;
  let microphoneClosed: Promise<void> = Promise.resolve();
  let microphoneClosedAt = -Infinity;
  let usedSeparateInput = false;
  let disposed = false;

  /** Keep practice available when the browser refuses to store progress. */
  async function store(write: Promise<void>): Promise<void> {
    try {
      await write;
    } catch {
      progressSaved.value = false;
    }
  }

  /** Open the saved copy at the requested cue or at the last one. */
  async function openLesson(): Promise<void> {
    const saved = await openSavedLesson(songId).catch((): undefined => undefined);

    if (disposed) return;

    if (!saved?.audio || !saved.lesson.cues.length) {
      lessonState.value = 'missing';

      return;
    }

    let startCueId = requestedCueId;

    try {
      const progress = await loadProgress(songId);
      startCueId ??= progress.cueId;
      const phrases = new Map(saved.lesson.cues.map(({ id, text }) => [id, text]));
      attempts.value = progress.attempts.map((attempt) => ({
        ...attempt,
        words: matchWords(phrases.get(attempt.cueId) ?? '', attempt.transcript),
      }));
    } catch {
      progressSaved.value = false;
    }

    if (disposed) return;

    lesson.value = saved.lesson;
    cueIndex.value = Math.max(
      0,
      saved.lesson.cues.findIndex(({ id }) => id === startCueId),
    );
    void store(saveCurrentCue(songId, saved.lesson.cues[cueIndex.value].id));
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

  /** Match the words heard so far. Skip updates that a slow device cannot keep up with. */
  function followWords(phrase: string, signal: AbortSignal): (recording: PhraseRecording) => void {
    let busy = false;
    let fastEnough = true;

    return async ({ samples, sampleRate }): Promise<void> => {
      if (busy || !fastEnough) return;

      busy = true;
      const startedAt = performance.now();

      try {
        const { text } = await recognizer.recognize(samples, sampleRate);

        if (!signal.aborted) liveWords.value = matchWords(phrase, text);

        fastEnough = performance.now() - startedAt < LIVE_DECODE_LIMIT_MS;
      } catch {
        // The full recording is still checked at the end.
        fastEnough = false;
      } finally {
        busy = false;
      }
    };
  }

  /** Record a phrase and remember when the microphone closes. */
  function record(
    source: Microphone,
    phrase: string,
    signal: AbortSignal,
  ): Promise<PhraseRecording> {
    const separateInput = Boolean(readMicrophonePreference());
    sound.watch();
    const recording = recordPhrase(source, signal, {
      started: (finish): void => {
        finishRecording = finish;
        phase.value = 'recording';
      },
      progressed: followWords(phrase, signal),
    }).finally(async (): Promise<void> => {
      await source.suspend();
      microphoneClosedAt = performance.now();
      usedSeparateInput = separateInput;

      if (!disposed) sound.recover(separateInput ? 0 : STEREO_SWITCH_MS);
    });
    microphoneClosed = recording.then(
      (): undefined => undefined,
      (): undefined => undefined,
    );

    return recording;
  }

  /** Find how much of the pause before automatic advance remains with a separate input. */
  function remainingAdvancePause(automatic: boolean): number {
    if (!automatic || !usedSeparateInput) return 0;

    return microphoneClosedAt + SEPARATE_INPUT_ADVANCE_MS - performance.now();
  }

  /** Wait for capture to close and for the headphones to return to stereo. */
  async function waitForPlayback(automatic: boolean, signal: AbortSignal): Promise<void> {
    phase.value = 'switching';
    await microphoneClosed;
    await sound.ready();
    signal.throwIfAborted();
    const remaining = remainingAdvancePause(automatic);

    if (remaining > 0) await pause(Math.ceil(remaining), signal);
  }

  /** Record a phrase, with the original played first when requested. Call this during a tap. */
  async function practice(withPlayback: boolean, automatic = false): Promise<void> {
    const target = cue.value;

    if (!target || !player.value) return;

    cancelRound();
    const current = new AbortController();
    const { signal } = current;
    round = current;
    problem.value = '';
    liveWords.value = [];

    try {
      microphone ??= createMicrophone();

      if (!automatic) microphone.wake();

      // A retry can be the first tap after a reload. Unlock playback for automatic advance.
      if (!withPlayback && !isLastCue.value) unlockPlayer(player.value);

      if (withPlayback) {
        if (!sound.isReady() || remainingAdvancePause(automatic) > 0) {
          if (!automatic) unlockPlayer(player.value);

          await waitForPlayback(automatic, signal);
        }

        phase.value = 'playing';
        await playCue(player.value, target, signal, automatic);
      }

      phase.value = 'opening';
      await microphoneClosed;
      signal.throwIfAborted();
      const { samples, sampleRate } = await record(microphone, target.text, signal);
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
      void store(saveAttempt(attempt));

      if (!isLastCue.value && allowsAutomaticAdvance(attempt.words)) {
        openCue(cueIndex.value + 1, true);

        return;
      }

      phase.value = 'result';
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

  /** Move to another cue, remember it and start it at once. */
  function openCue(index: number, automatic = false): void {
    const target = cues.value[index];

    if (!target) return;

    cancelRound();
    problem.value = '';
    cueIndex.value = index;
    phase.value = latestAttempt.value ? 'result' : 'ready';
    void store(saveCurrentCue(songId, target.id));

    if (recognizerState.value === 'ready') void practice(true, automatic);
  }

  /** Release the microphone when the page is hidden, because phones stop capture there. */
  function pauseWhenHidden(): void {
    const active = ['switching', 'playing', 'opening', 'recording', 'checking'].includes(
      phase.value,
    );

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
    sound.close();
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
    spokenWords,
    sound,
    prepareRecognizer,
    practice,
    finish,
    openCue,
  };
}
