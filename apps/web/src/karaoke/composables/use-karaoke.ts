import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import { openSavedLesson } from '../../offline/api/offline-library';
import type { OfflineLesson } from '../../offline/models/offline-lesson';
import { unlockPlayer } from '../../practice/audio/cue-player';
import type { LessonState, RecognizerState } from '../../practice/composables/use-shadow-practice';
import { matchWords, type WordResult } from '../../practice/models/word-match';
import { createMicrophone, type Microphone, type MicrophoneCapture } from '../../speech/microphone';
import type { Samples } from '../../speech/samples';
import { createSpeechRecognizer } from '../../speech/speech-recognizer';
import { createCueRecorder, TAIL_MS, type CueRecorder } from '../audio/cue-recorder';
import type { KaraokeLine } from '../models/karaoke-score';
import { keepScreenAwake } from './keep-screen-awake';

const FOLLOW_INTERVAL_MS = 100;
const LIVE_INTERVAL_MS = 500;
const LIVE_DECODE_LIMIT_MS = 1_000;
// A player that reaches its end starts again from the beginning.
const SEEK_END_GAP_MS = 500;

export type KaraokePhase = 'ready' | 'opening' | 'singing' | 'paused' | 'checking' | 'result';

interface Karaoke {
  lesson: Ref<OfflineLesson | undefined>;
  lessonState: Ref<LessonState>;
  recognizerState: Ref<RecognizerState>;
  audioUrl: Ref<string>;
  phase: Ref<KaraokePhase>;
  problem: Ref<string>;
  /** Index of the line that plays now, or -1 before the first line. */
  activeIndex: Ref<number>;
  positionMs: Ref<number>;
  /** Word results by cue index. */
  words: Ref<Record<number, WordResult[]>>;
  /** Lines that were checked in this session. */
  lines: ComputedRef<KaraokeLine[]>;
  uncheckedCount: ComputedRef<number>;
  prepareRecognizer: () => Promise<void>;
  sing: () => Promise<void>;
  pause: (reason?: string) => void;
  finish: () => Promise<void>;
  /** Move the song to a position while it plays or is paused. */
  seek: (positionMs: number) => void;
}

/** Play a saved song, listen to the learner and match the words of each line. */
export function useKaraoke(songId: string, player: Ref<HTMLAudioElement | undefined>): Karaoke {
  const lesson = ref<OfflineLesson>();
  const lessonState = ref<LessonState>('loading');
  const recognizerState = ref<RecognizerState>('loading');
  const audioUrl = ref('');
  const phase = ref<KaraokePhase>('ready');
  const problem = ref('');
  const activeIndex = ref(-1);
  const positionMs = ref(0);
  const words = ref<Record<number, WordResult[]>>({});
  const checked = ref(new Set<number>());
  const unchecked = ref(new Set<number>());
  const cues = computed(() => lesson.value?.cues ?? []);
  const lines = computed(() =>
    cues.value.flatMap(({ id, text }, index) =>
      checked.value.has(index) ? [{ cueId: id, text, words: words.value[index] }] : [],
    ),
  );
  const uncheckedCount = computed(() => unchecked.value.size);

  const recognizer = createSpeechRecognizer();
  let microphone: Microphone | undefined;
  let capture: MicrophoneCapture | undefined;
  let sampleRate = 0;
  let recorder: CueRecorder = createCueRecorder([]);
  let session = new AbortController();
  let opening: AbortController | undefined;
  let checks: Promise<void>[] = [];
  let pendingChecks = 0;
  let liveBusy = false;
  let liveStartedAt = 0;
  let slowIndex = -1;
  let singingIndex = -1;
  let timer: number | undefined;
  let allowSleep: (() => void) | undefined;
  let disposed = false;

  /** Open the saved copy of the song. */
  async function openLesson(): Promise<void> {
    const saved = await openSavedLesson(songId).catch((): undefined => undefined);

    if (disposed) return;

    if (!saved?.audio || !saved.lesson.cues.length) {
      lessonState.value = 'missing';

      return;
    }

    lesson.value = saved.lesson;
    audioUrl.value = URL.createObjectURL(saved.audio);
    lessonState.value = 'ready';
    void prepareRecognizer();
  }

  /** Load the speech model before the song starts. */
  async function prepareRecognizer(): Promise<void> {
    recognizerState.value = 'loading';

    try {
      await recognizer.prepare();
      recognizerState.value = 'ready';
    } catch {
      recognizerState.value = 'failed';
    }
  }

  /** Forget the previous session and return to the start of the song. */
  function reset(source: HTMLAudioElement): void {
    session.abort();
    session = new AbortController();
    recorder = createCueRecorder(cues.value);
    checks = [];
    slowIndex = -1;
    singingIndex = -1;
    words.value = {};
    checked.value = new Set();
    unchecked.value = new Set();
    activeIndex.value = -1;
    positionMs.value = 0;
    source.currentTime = 0;
  }

  /** Stop the song and close the microphone. */
  function stopSound(): void {
    opening?.abort();
    opening = undefined;
    window.clearInterval(timer);
    capture?.stop();
    capture = undefined;
    allowSleep?.();
    allowSleep = undefined;
    player.value?.pause();
  }

  /** Match the full audio of a finished line. */
  async function checkLine(index: number, samples: Samples): Promise<void> {
    const { signal } = session;
    pendingChecks++;

    try {
      const text = samples.length ? (await recognizer.recognize(samples, sampleRate)).text : '';

      if (signal.aborted) return;

      words.value[index] = matchWords(cues.value[index].text, text);
      checked.value.add(index);
      unchecked.value.delete(index);
    } catch {
      if (!signal.aborted && !checked.value.has(index)) unchecked.value.add(index);
    } finally {
      pendingChecks--;
    }
  }

  /** Check the lines whose windows ended before a playback position. */
  function checkFinishedLines(position: number): void {
    for (const { index, samples } of recorder.takeFinished(position)) {
      checks.push(checkLine(index, samples));
    }
  }

  /** Highlight the words heard so far in the active line. Finished lines are checked first. */
  async function followWords(): Promise<void> {
    const index = activeIndex.value;
    const startedAt = performance.now();
    const waiting = liveBusy || pendingChecks || startedAt - liveStartedAt < LIVE_INTERVAL_MS;

    if (waiting || index === slowIndex) return;

    const { signal } = session;
    const samples = recorder.copy(index);

    if (!samples) return;

    liveBusy = true;
    liveStartedAt = startedAt;

    try {
      const { text } = await recognizer.recognize(samples, sampleRate);

      if (signal.aborted) return;

      if (!checked.value.has(index)) words.value[index] = matchWords(cues.value[index].text, text);

      if (performance.now() - startedAt > LIVE_DECODE_LIMIT_MS) slowIndex = index;
    } catch {
      // The full line is still checked after its window closes.
      slowIndex = index;
    } finally {
      liveBusy = false;
    }
  }

  /** Show a playback position and the line that belongs to it. */
  function showPosition(position: number): void {
    const next = cues.value.findIndex(({ startMs }) => startMs > position);
    positionMs.value = position;
    activeIndex.value = (next < 0 ? cues.value.length : next) - 1;
  }

  /** Drop the earlier result of a line when the learner starts to sing it again. */
  function restartLine(index: number): void {
    if (!recorder.isOpen(index)) return;

    delete words.value[index];
    checked.value.delete(index);
    unchecked.value.delete(index);
  }

  /** Follow the playback position with the lyrics and the word checks. */
  function follow(): void {
    if (!player.value || phase.value !== 'singing') return;

    const position = player.value.currentTime * 1000;
    showPosition(position);

    if (activeIndex.value !== singingIndex) {
      singingIndex = activeIndex.value;
      restartLine(singingIndex);
    }

    checkFinishedLines(position);
    void followWords();
  }

  /** Start the song from the beginning or continue it after a pause. Call this during a tap. */
  async function sing(): Promise<void> {
    const source = player.value;

    if (!source || recognizerState.value !== 'ready') return;

    const returnPhase = phase.value === 'paused' ? 'paused' : 'ready';

    if (returnPhase === 'ready') reset(source);

    const current = new AbortController();
    opening = current;
    problem.value = '';
    phase.value = 'opening';

    try {
      microphone ??= createMicrophone();
      microphone.wake();
      unlockPlayer(source);
      const opened = await microphone.open(
        (samples): void => {
          if (phase.value === 'singing' && !source.paused) {
            recorder.receive(samples, source.currentTime * 1000);
          }
        },
        (): void => pause('The microphone was interrupted. Continue when it is ready.'),
      );

      if (current.signal.aborted) {
        opened.stop();

        return;
      }

      capture = opened;
      sampleRate = opened.sampleRate;
      await source.play();

      if (current.signal.aborted) return;

      phase.value = 'singing';
      allowSleep = keepScreenAwake();
      timer = window.setInterval(follow, FOLLOW_INTERVAL_MS);
    } catch (cause) {
      if (current.signal.aborted) return;

      phase.value = returnPhase;
      stopSound();
      problem.value = cause instanceof Error ? cause.message : 'The song could not be started.';
    }
  }

  /** Pause the song and close the microphone. The session can continue from here. */
  function pause(reason = ''): void {
    if (phase.value !== 'singing' && phase.value !== 'opening') return;

    phase.value = 'paused';
    problem.value = reason;
    stopSound();
  }

  /** End the session and show the result for the lines that have ended. */
  async function finish(): Promise<void> {
    const source = player.value;

    if (!source || (phase.value !== 'singing' && phase.value !== 'paused')) return;

    const { signal } = session;
    phase.value = 'checking';
    problem.value = '';
    checkFinishedLines(source.ended ? Infinity : source.currentTime * 1000 + TAIL_MS);
    stopSound();
    await Promise.all(checks);

    if (signal.aborted) return;

    if (checked.value.size || unchecked.value.size) {
      phase.value = 'result';
    } else {
      problem.value = 'Sing at least one line to see a result.';
      phase.value = 'ready';
    }
  }

  /** Check the lines that have ended, then continue from another position. */
  function seek(target: number): void {
    const source = player.value;

    if (!source || !lesson.value) return;

    if (phase.value !== 'singing' && phase.value !== 'paused') return;

    checkFinishedLines(source.currentTime * 1000 + TAIL_MS);
    const position = Math.max(0, Math.min(target, lesson.value.durationMs - SEEK_END_GAP_MS));
    recorder.seek(position);
    source.currentTime = position / 1000;
    singingIndex = -1;
    showPosition(position);
  }

  /** Pause when the page is hidden, because phones stop the microphone there. */
  function pauseWhenHidden(): void {
    if (document.visibilityState === 'hidden') {
      pause('The song paused while the app was in the background.');
    }
  }

  onMounted((): void => {
    document.addEventListener('visibilitychange', pauseWhenHidden);
    void openLesson();
  });

  onUnmounted((): void => {
    disposed = true;
    document.removeEventListener('visibilitychange', pauseWhenHidden);
    session.abort();
    stopSound();
    microphone?.close();
    recognizer.close();
    URL.revokeObjectURL(audioUrl.value);
  });

  return {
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
  };
}
