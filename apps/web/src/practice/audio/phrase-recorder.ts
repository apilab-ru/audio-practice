import type { Microphone, MicrophoneCapture } from '../../speech/microphone';
import { createFinishDetector, measureLevel } from './finish-detector';

const LEVEL_FRAME_MS = 30;
const SILENCE_LIMIT_MS = 10_000;
const RECORDING_LIMIT_MS = 45_000;
const PROGRESS_INTERVAL_MS = 500;

type Samples = Float32Array<ArrayBuffer>;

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

/** Join the recorded blocks into one buffer. */
function joinSamples(blocks: Samples[]): Samples {
  const samples = new Float32Array(blocks.reduce((count, block) => count + block.length, 0));
  let offset = 0;

  for (const block of blocks) {
    samples.set(block, offset);
    offset += block.length;
  }

  return samples;
}

/** Record one phrase. The microphone opens for this phrase only and always closes afterwards. */
export async function recordPhrase(
  microphone: Microphone,
  signal: AbortSignal,
  { started, progressed }: RecordingEvents,
): Promise<PhraseRecording> {
  const blocks: Samples[] = [];
  const detect = createFinishDetector();
  let capture: MicrophoneCapture | undefined;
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
    if (!capture) return;

    const durationMs = (samples.length / capture.sampleRate) * 1000;
    blocks.push(samples);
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
    started(finish);
    await finished;

    return { samples: joinSamples(blocks), sampleRate: capture.sampleRate };
  } finally {
    signal.removeEventListener('abort', abort);
    capture?.stop();
  }
}
