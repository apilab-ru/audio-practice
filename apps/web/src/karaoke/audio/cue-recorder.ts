import { joinSamples, type Samples } from '../../speech/samples';

const LEAD_MS = 300;
/** The learner sings slightly later than the recording. */
export const TAIL_MS = 800;
const WINDOW_LIMIT_MS = 20_000;

interface CueTimes {
  startMs: number;
  endMs: number;
}

export interface CueAudio {
  index: number;
  samples: Samples;
}

export interface CueRecorder {
  /** Add microphone audio captured at a playback position. */
  receive: (samples: Samples, positionMs: number) => void;
  /** Copy the audio captured so far for a cue that is still open. */
  copy: (index: number) => Samples | undefined;
  /** Remove and return the cues whose windows ended before a playback position. */
  takeFinished: (positionMs: number) => CueAudio[];
  /** Continue from another position. Record only the cues that start after it. */
  seek: (positionMs: number) => void;
  /** Report whether a cue is still being recorded. */
  isOpen: (index: number) => boolean;
}

/** Cut continuous microphone audio into one window for each cue. Cues are in playback order. */
export function createCueRecorder(cues: CueTimes[]): CueRecorder {
  const windows = cues.map(({ startMs, endMs }) => ({
    startMs: startMs - LEAD_MS,
    // A long instrumental part after a line contains no words of that line.
    endMs: Math.min(endMs + TAIL_MS, startMs + WINDOW_LIMIT_MS),
    blocks: [] as Samples[],
  }));
  let firstOpen = 0;

  return {
    receive: (samples, positionMs): void => {
      for (let index = firstOpen; index < windows.length; index++) {
        const { startMs, endMs, blocks } = windows[index];

        if (positionMs < startMs) return;

        if (positionMs < endMs) blocks.push(samples);
      }
    },
    copy: (index): Samples | undefined => {
      const blocks = index >= firstOpen ? windows[index]?.blocks : undefined;

      return blocks?.length ? joinSamples(blocks) : undefined;
    },
    takeFinished: (positionMs): CueAudio[] => {
      const finished: CueAudio[] = [];

      while (firstOpen < windows.length && windows[firstOpen].endMs <= positionMs) {
        const samples = joinSamples(windows[firstOpen].blocks);
        windows[firstOpen].blocks = [];
        finished.push({ index: firstOpen, samples });
        firstOpen++;
      }

      return finished;
    },
    seek: (positionMs): void => {
      const next = cues.findIndex(({ startMs }) => startMs >= positionMs);
      firstOpen = next < 0 ? windows.length : next;
      windows.forEach((window) => {
        window.blocks = [];
      });
    },
    isOpen: (index): boolean => index >= firstOpen && index < windows.length,
  };
}
