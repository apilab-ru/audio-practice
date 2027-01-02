// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSoundRecovery, type OutputFormat } from './sound-recovery';

const STEREO: OutputFormat = { sampleRate: 44_100, channels: 2 };
const HEADSET: OutputFormat = { sampleRate: 16_000, channels: 1 };
const FALLBACK_MS = 2_000;

beforeEach((): void => {
  vi.useFakeTimers();
});

afterEach((): void => {
  vi.useRealTimers();
});

it('waits past the fallback period until the headphones return to stereo', async () => {
  let output = STEREO;
  const sound = createSoundRecovery(() => output);
  sound.watch();
  output = HEADSET;
  sound.recover(FALLBACK_MS);

  await vi.advanceTimersByTimeAsync(2_400);
  expect(sound.isReady()).toBe(false);

  output = STEREO;
  await vi.advanceTimersByTimeAsync(100);
  expect(sound.isReady()).toBe(true);
});

it('does not wait for the fallback period after stereo returns', async () => {
  let output = STEREO;
  const sound = createSoundRecovery(() => output);
  sound.watch();
  output = HEADSET;
  await vi.advanceTimersByTimeAsync(500);
  output = STEREO;
  sound.recover(FALLBACK_MS);

  expect(sound.isReady()).toBe(true);
});

it('uses the fallback period when the browser shows no change', async () => {
  const sound = createSoundRecovery(() => STEREO);
  sound.watch();
  sound.recover(FALLBACK_MS);

  await vi.advanceTimersByTimeAsync(FALLBACK_MS - 1);
  expect(sound.isReady()).toBe(false);

  await vi.advanceTimersByTimeAsync(1);
  expect(sound.isReady()).toBe(true);
});

it('remembers stereo when a new recording starts in headset mode', async () => {
  let output = STEREO;
  const sound = createSoundRecovery(() => output);
  sound.watch();
  output = HEADSET;
  sound.recover(FALLBACK_MS);
  sound.watch();
  sound.recover(FALLBACK_MS);

  await vi.advanceTimersByTimeAsync(FALLBACK_MS);
  expect(sound.isReady()).toBe(false);

  output = STEREO;
  await vi.advanceTimersByTimeAsync(100);
  expect(sound.isReady()).toBe(true);
});

it('stops waiting when stereo does not return', async () => {
  let output = STEREO;
  const sound = createSoundRecovery(() => output);
  sound.watch();
  output = HEADSET;
  sound.recover(FALLBACK_MS);

  const ready = vi.fn();
  void sound.ready().then(ready);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(ready).toHaveBeenCalledOnce();
});
