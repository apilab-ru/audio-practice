import { describe, expect, it } from 'vitest';
import { createFinishDetector, type SpeechState } from './finish-detector';

const FRAME_MS = 30;

/** Feed a sequence of levels and durations and return the state after each part. */
function follow(parts: [level: number, durationMs: number][]): SpeechState[] {
  const detect = createFinishDetector();

  return parts.map(([level, durationMs]) => {
    let state: SpeechState = 'waiting';

    for (let elapsed = 0; elapsed < durationMs; elapsed += FRAME_MS) {
      state = detect(level, FRAME_MS);
    }

    return state;
  });
}

describe('createFinishDetector', () => {
  it('waits for speech and finishes after a long pause', () => {
    expect(
      follow([
        [0.002, 5000],
        [0.1, 800],
        [0.002, 1600],
      ]),
    ).toEqual(['waiting', 'speaking', 'finished']);
  });

  it('keeps recording through a brief pause between words', () => {
    expect(
      follow([
        [0.002, 500],
        [0.1, 600],
        [0.002, 1200],
        [0.1, 600],
        [0.002, 1600],
      ]),
    ).toEqual(['waiting', 'speaking', 'speaking', 'speaking', 'finished']);
  });

  it('ignores steady background noise and short clicks', () => {
    expect(
      follow([
        [0.02, 3000],
        [0.3, 60],
        [0.02, 3000],
      ]),
    ).toEqual(['waiting', 'waiting', 'waiting']);
  });

  it('separates speech from background noise', () => {
    expect(
      follow([
        [0.02, 1000],
        [0.2, 800],
        [0.02, 1600],
      ]),
    ).toEqual(['waiting', 'speaking', 'finished']);
  });

  it('detects speech that starts with the recording', () => {
    expect(
      follow([
        [0.1, 800],
        [0.002, 1600],
      ]),
    ).toEqual(['speaking', 'finished']);
  });
});
