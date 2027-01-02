// @vitest-environment jsdom

import { expect, it, vi } from 'vitest';
import type { Microphone } from '../../speech/microphone';
import { recordPhrase } from './phrase-recorder';

it('keeps the first samples even if they arrive before opening resolves', async () => {
  const stop = vi.fn();
  const microphone: Microphone = {
    open: async (receive) => {
      receive(new Float32Array([0.25, -0.25]));

      return { sampleRate: 16_000, stop };
    },
    wake: vi.fn(),
    suspend: vi.fn(),
    close: vi.fn(),
  };
  const started = vi.fn((finish: () => void): void => finish());
  const recording = await recordPhrase(microphone, new AbortController().signal, {
    started,
    progressed: vi.fn(),
  });

  expect(started).toHaveBeenCalledOnce();
  expect(recording.samples).toEqual(new Float32Array([0.25, -0.25]));
  expect(stop).toHaveBeenCalledOnce();
});
