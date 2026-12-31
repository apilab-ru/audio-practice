import { describe, expect, it } from 'vitest';
import { createCueRecorder } from './cue-recorder';

const cues = [
  { startMs: 1_000, endMs: 3_000 },
  { startMs: 3_000, endMs: 60_000 },
];

describe('cue recorder', () => {
  it('gives audio near a line change to both lines', () => {
    const recorder = createCueRecorder(cues);
    recorder.receive(new Float32Array([1]), 100);
    recorder.receive(new Float32Array([2]), 800);
    recorder.receive(new Float32Array([3]), 2_000);
    recorder.receive(new Float32Array([4]), 3_500);
    recorder.receive(new Float32Array([5]), 4_000);

    expect(recorder.takeFinished(3_700)).toEqual([]);
    expect(recorder.takeFinished(3_800)).toEqual([
      { index: 0, samples: new Float32Array([2, 3, 4]) },
    ]);
    expect(recorder.copy(0)).toBeUndefined();
    expect(recorder.copy(1)).toEqual(new Float32Array([4, 5]));
  });

  it('ends a line early when a long instrumental part follows', () => {
    const recorder = createCueRecorder(cues);
    recorder.receive(new Float32Array([1]), 10_000);
    recorder.receive(new Float32Array([2]), 30_000);

    expect(recorder.takeFinished(30_000).map(({ index }) => index)).toEqual([0, 1]);
  });

  it('leaves out the lines that a jump skips or enters in the middle', () => {
    const recorder = createCueRecorder([...cues, { startMs: 60_000, endMs: 62_000 }]);
    recorder.receive(new Float32Array([1]), 1_500);
    recorder.seek(20_000);
    recorder.receive(new Float32Array([2]), 20_100);
    recorder.receive(new Float32Array([3]), 60_500);

    expect(recorder.isOpen(1)).toBe(false);
    expect(recorder.takeFinished(Infinity)).toEqual([{ index: 2, samples: new Float32Array([3]) }]);
  });

  it('records a line again after a jump back', () => {
    const recorder = createCueRecorder(cues);
    recorder.receive(new Float32Array([1]), 1_500);
    recorder.takeFinished(3_800);
    recorder.seek(1_000);
    recorder.receive(new Float32Array([2]), 1_500);

    expect(recorder.isOpen(0)).toBe(true);
    expect(recorder.takeFinished(3_800)).toEqual([{ index: 0, samples: new Float32Array([2]) }]);
  });

  it('returns lines without audio so that they count as missed', () => {
    const recorder = createCueRecorder(cues);

    expect(recorder.takeFinished(Infinity)).toEqual([
      { index: 0, samples: new Float32Array() },
      { index: 1, samples: new Float32Array() },
    ]);
  });
});
