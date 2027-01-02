const SEEK_TOLERANCE_SECONDS = 0.25;
const CUE_TAIL_SECONDS = 0.2;
const MIN_CHECK_MS = 10;
const MAX_CHECK_MS = 250;

interface CueTimes {
  startMs: number;
  endMs: number;
}

/** Start the player briefly during a tap, because iOS then allows playback after the tap. */
export function unlockPlayer(player: HTMLAudioElement): void {
  if (player.played.length) return;

  void player.play().catch((): undefined => undefined);
  player.pause();
}

/** Play one cue and resolve after playback has stopped. Call this during a tap. */
export async function playCue(
  player: HTMLAudioElement,
  cue: CueTimes,
  signal: AbortSignal,
  automatic = false,
): Promise<void> {
  const start = cue.startMs / 1000;
  const end = cue.endMs / 1000 + CUE_TAIL_SECONDS;
  const waitForSeek = automatic || player.played.length > 0;
  const stop = (): void => player.pause();
  // Stop at once, because the next round can start the same player in this tap.
  signal.addEventListener('abort', stop);

  try {
    if (waitForSeek && player.readyState === HTMLMediaElement.HAVE_NOTHING) {
      await waitForMedia(player, 'loadedmetadata', signal);
      signal.throwIfAborted();
    }

    player.currentTime = start;

    if (waitForSeek && player.seeking) {
      await waitForMedia(player, 'seeked', signal);
      signal.throwIfAborted();
    }

    await player.play();
    signal.throwIfAborted();

    // On the first tap, play before yielding so the browser grants playback permission.
    if (!waitForSeek && Math.abs(player.currentTime - start) > SEEK_TOLERANCE_SECONDS) {
      player.currentTime = start;
    }

    await reachCueEnd(player, end, signal);
  } finally {
    signal.removeEventListener('abort', stop);

    if (!signal.aborted) stop();
  }
}

/** Wait for the player to reach the cue while keeping the round cancellable. */
function waitForMedia(
  player: HTMLAudioElement,
  event: 'loadedmetadata' | 'seeked',
  signal: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const finish = (settle: () => void): void => {
      player.removeEventListener(event, ready);
      player.removeEventListener('error', fail);
      signal.removeEventListener('abort', cancel);
      settle();
    };
    const ready = (): void => finish(resolve);
    const fail = (): void =>
      finish((): void => reject(new Error('Playback could not start. Try again.')));
    const cancel = (): void => finish((): void => reject(signal.reason));

    if (player.error) {
      fail();

      return;
    }

    player.addEventListener(event, ready);
    player.addEventListener('error', fail);
    signal.addEventListener('abort', cancel);
  });
}

/** Wait for the playback position and fail if something else stops the player. */
function reachCueEnd(player: HTMLAudioElement, end: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let timer: number | undefined;

    const finish = (settle: () => void): void => {
      window.clearTimeout(timer);
      player.removeEventListener('pause', check);
      player.removeEventListener('error', fail);
      player.removeEventListener('waiting', reportBuffering);
      signal.removeEventListener('abort', abort);
      settle();
    };
    const fail = (): void =>
      finish((): void => reject(new Error('Playback was interrupted. Try again.')));
    const abort = (): void => finish((): void => reject(signal.reason));
    const reportBuffering = (): void => {
      if (import.meta.env.DEV) {
        console.warn('Shadow and Repeat is waiting for audio data.', {
          position: player.currentTime,
          readyState: player.readyState,
        });
      }
    };

    /** Check more often as the end of the cue approaches. */
    function check(): void {
      const remaining = end - player.currentTime;

      if (remaining <= 0 || player.ended) {
        finish(resolve);
      } else if (player.paused) {
        fail();
      } else {
        window.clearTimeout(timer);
        timer = window.setTimeout(
          check,
          Math.min(MAX_CHECK_MS, Math.max(MIN_CHECK_MS, remaining * 1000)),
        );
      }
    }

    player.addEventListener('pause', check);
    player.addEventListener('error', fail);
    player.addEventListener('waiting', reportBuffering);
    signal.addEventListener('abort', abort);
    check();
  });
}
