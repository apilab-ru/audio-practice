const WATCH_INTERVAL_MS = 500;
const CHECK_INTERVAL_MS = 100;
const RECOVERY_LIMIT_MS = 5_000;

export interface OutputFormat {
  sampleRate: number;
  channels: number;
}

export interface SoundReadiness {
  /** Tell whether playback can start now with full sound. */
  isReady: () => boolean;
  /** Resolve when playback can start with full sound. */
  ready: () => Promise<void>;
}

export interface SoundRecovery extends SoundReadiness {
  /** Remember the normal output and watch it. Call this before the microphone opens. */
  watch: () => void;
  /** Wait for the normal output. Use the fallback period when the browser shows no change. */
  recover: (fallbackMs: number) => void;
  close: () => void;
}

interface PendingRecovery {
  promise: Promise<void>;
  resolve: () => void;
}

/** Read the current output. An existing audio context keeps the format it started with. */
function readOutputFormat(): OutputFormat | undefined {
  try {
    const context = new AudioContext();
    const format = {
      sampleRate: context.sampleRate,
      channels: context.destination.maxChannelCount,
    };
    void context.close().catch((): undefined => undefined);

    return format;
  } catch {
    return undefined;
  }
}

/** Create a wait that ends from outside. */
function createPendingRecovery(): PendingRecovery {
  let resolve: () => void = (): void => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
}

/**
 * Follow Bluetooth headphones between stereo and headset mode.
 * Headset mode lowers the sample rate and the number of output channels.
 */
export function createSoundRecovery(
  read: () => OutputFormat | undefined = readOutputFormat,
): SoundRecovery {
  let normal: OutputFormat | undefined;
  let pending: PendingRecovery | undefined;
  let changed = false;
  let timer: number | undefined;

  /** Compare the current output with the one before recording. */
  const isReduced = (): boolean => {
    const current = read();

    if (!normal || !current) return false;

    return current.sampleRate < normal.sampleRate || current.channels < normal.channels;
  };

  const finish = (): void => {
    window.clearTimeout(timer);
    pending?.resolve();
    pending = undefined;
  };

  const watch = (): void => {
    window.clearTimeout(timer);

    // A new recording can start before stereo returns. Keep the normal output known so far.
    if (!pending) {
      normal = read();
      changed = false;
      pending = createPendingRecovery();
    }

    const check = (): void => {
      changed ||= isReduced();

      if (!changed) timer = window.setTimeout(check, WATCH_INTERVAL_MS);
    };

    if (!changed) timer = window.setTimeout(check, WATCH_INTERVAL_MS);
  };

  const recover = (fallbackMs: number): void => {
    window.clearTimeout(timer);
    const startedAt = performance.now();

    const check = (): void => {
      const reduced = isReduced();
      changed ||= reduced;
      const limit = changed ? RECOVERY_LIMIT_MS : fallbackMs;
      const remaining = startedAt + limit - performance.now();

      if ((changed && !reduced) || remaining <= 0) {
        finish();

        return;
      }

      timer = window.setTimeout(check, Math.min(CHECK_INTERVAL_MS, Math.ceil(remaining)));
    };

    check();
  };

  return {
    isReady: () => !pending,
    ready: () => pending?.promise ?? Promise.resolve(),
    watch,
    recover,
    close: finish,
  };
}
