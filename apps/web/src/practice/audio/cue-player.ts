const SEEK_TOLERANCE_SECONDS = 0.25;
const END_TOLERANCE_SECONDS = 0.03;
// Headphones play the sound late, and singers often hold the last word past the cue.
const TAIL_SECONDS = 0.4;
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
): Promise<void> {
  const start = cue.startMs / 1000;
  const end = cue.endMs / 1000 + TAIL_SECONDS;
  const stop = (): void => player.pause();
  // Stop at once, because the next round can start the same player in this tap.
  signal.addEventListener('abort', stop);
  player.currentTime = start;

  try {
    await player.play();
    signal.throwIfAborted();

    // Some browsers ignore a seek that happens before the recording has loaded.
    if (Math.abs(player.currentTime - start) > SEEK_TOLERANCE_SECONDS) player.currentTime = start;

    await reachCueEnd(player, end, signal);
  } finally {
    signal.removeEventListener('abort', stop);

    if (!signal.aborted) stop();
  }
}

/** Wait for the playback position and fail if something else stops the player. */
function reachCueEnd(player: HTMLAudioElement, end: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let timer: number | undefined;

    const finish = (settle: () => void): void => {
      window.clearTimeout(timer);
      player.removeEventListener('pause', check);
      player.removeEventListener('error', fail);
      signal.removeEventListener('abort', abort);
      settle();
    };
    const fail = (): void =>
      finish((): void => reject(new Error('Playback was interrupted. Try again.')));
    const abort = (): void => finish((): void => reject(signal.reason));

    /** Check more often as the end of the cue approaches. */
    function check(): void {
      const remaining = end - player.currentTime;

      if (remaining <= END_TOLERANCE_SECONDS || player.ended) {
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
    signal.addEventListener('abort', abort);
    check();
  });
}
