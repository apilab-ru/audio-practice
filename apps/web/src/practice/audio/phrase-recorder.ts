import type { Microphone, MicrophoneCapture } from '../../speech/microphone';
import { joinSamples, type Samples } from '../../speech/samples';
import { createFinishDetector, measureLevel } from './finish-detector';

const LEVEL_FRAME_MS = 30;
const FIRST_SAMPLES_TIMEOUT_MS = 5_000;
const SILENCE_LIMIT_MS = 10_000;
const RECORDING_LIMIT_MS = 45_000;
const PROGRESS_INTERVAL_MS = 500;

export interface PhraseRecording {
  samples: Samples;
  sampleRate: number;
}

interface RecordingEvents {
  /** Receives the action that ends the recording. */
  started: (finish: () => void) => void;
  /** Receives a copy of the audio so far while the learner speaks. */
  progressed: (recording: PhraseRecording) => void;
}

/** Record one phrase. The microphone opens for this phrase only and always closes afterwards. */
export async function recordPhrase(
  microphone: Microphone,
  signal: AbortSignal,
  { started, progressed }: RecordingEvents,
): Promise<PhraseRecording> {
  const blocks: Samples[] = [];
  const pending: Samples[] = [];
  const detect = createFinishDetector();
  let capture: MicrophoneCapture | undefined;
  let startupTimer: number | undefined;
  let frame: Samples[] = [];
  let frameMs = 0;
  let recordedMs = 0;
  let progressMs = 0;
  let finish: () => void = (): void => undefined;
  let fail: (cause: unknown) => void = finish;
  const finished = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  // The microphone can fail before the code below starts to wait.
  finished.catch((): undefined => undefined);
  const abort = (): void => fail(signal.reason);

  const receive = (samples: Samples): void => {
    if (signal.aborted || !samples.length) return;

    if (!capture) {
      pending.push(samples);

      return;
    }

    const durationMs = (samples.length / capture.sampleRate) * 1000;
    blocks.push(samples);

    if (blocks.length === 1) {
      window.clearTimeout(startupTimer);
      started(finish);
    }

    frame.push(samples);
    frameMs += durationMs;
    recordedMs += durationMs;

    if (frameMs < LEVEL_FRAME_MS) return;

    const state = detect(measureLevel(joinSamples(frame)), frameMs);
    frame = [];
    frameMs = 0;

    if (
      state === 'finished' ||
      recordedMs >= RECORDING_LIMIT_MS ||
      (state === 'waiting' && recordedMs >= SILENCE_LIMIT_MS)
    ) {
      finish();
    } else if (state === 'speaking' && recordedMs - progressMs >= PROGRESS_INTERVAL_MS) {
      progressMs = recordedMs;
      progressed({ samples: joinSamples(blocks), sampleRate: capture.sampleRate });
    }
  };

  try {
    capture = await microphone.open(receive, (): void =>
      fail(new Error('The microphone was interrupted. Try again.')),
    );
    signal.throwIfAborted();
    signal.addEventListener('abort', abort);
    startupTimer = window.setTimeout(
      (): void => fail(new Error('The microphone did not start. Try again.')),
      FIRST_SAMPLES_TIMEOUT_MS,
    );
    pending.forEach(receive);
    pending.length = 0;
    await finished;

    return { samples: joinSamples(blocks), sampleRate: capture.sampleRate };
  } finally {
    window.clearTimeout(startupTimer);
    signal.removeEventListener('abort', abort);
    capture?.stop();
  }
}
