const MIN_NOISE = 0.001;
const MAX_STARTING_NOISE = 0.02;
const SPEECH_TO_NOISE = 3;
const MIN_SPEECH_LEVEL = 0.008;
const NOISE_RISE_PER_SECOND = 0.3;
const SPEECH_START_MS = 120;
const PAUSE_MS = 1_500;

export type SpeechState = 'waiting' | 'speaking' | 'finished';

/** Follow microphone levels and report when the learner has stopped speaking. */
export function createFinishDetector(): (level: number, durationMs: number) => SpeechState {
  let noise: number | undefined;
  let speechMs = 0;
  let quietMs = 0;
  let state: SpeechState = 'waiting';

  return (level, durationMs): SpeechState => {
    if (state === 'finished') return state;

    // The quietest recent level is the background. It drops at once and rises slowly.
    const risen =
      noise === undefined
        ? MAX_STARTING_NOISE
        : noise * (1 + (NOISE_RISE_PER_SECOND * durationMs) / 1000);
    noise = Math.max(MIN_NOISE, Math.min(level, risen));

    if (level >= Math.max(MIN_SPEECH_LEVEL, noise * SPEECH_TO_NOISE)) {
      speechMs += durationMs;
      quietMs = 0;

      if (speechMs >= SPEECH_START_MS) state = 'speaking';

      return state;
    }

    quietMs += durationMs;

    if (state === 'speaking') {
      if (quietMs >= PAUSE_MS) state = 'finished';
    } else {
      speechMs = Math.max(0, speechMs - durationMs);
    }

    return state;
  };
}

/** Measure the loudness of one block of samples. */
export function measureLevel(samples: Float32Array): number {
  const energy = samples.reduce((sum, sample) => sum + sample * sample, 0);

  return Math.sqrt(energy / samples.length);
}
