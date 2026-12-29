export interface SpikeCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

const TIMED_LINE = /^\[(\d+):([0-5]\d)(?:[.:](\d{1,3}))?\]\s*(.*)$/u;
const MAX_CUE_SECONDS = 8;

/** Read supplied LRC timestamps and stop each test at the next timestamp or the sample limit. */
export function parseSpikeCues(source: string): SpikeCue[] {
  const lines = source
    .split(/\r?\n/u)
    .flatMap((line) => {
      const match = TIMED_LINE.exec(line.trim());
      if (!match) return [];

      const startSeconds =
        Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] ?? '0'}`);

      return [{ startSeconds, text: match[4].trim() }];
    })
    .sort((left, right) => left.startSeconds - right.startSeconds);

  return lines.flatMap((line, index) => {
    const nextTime = lines[index + 1]?.startSeconds ?? line.startSeconds + MAX_CUE_SECONDS;
    if (!line.text || nextTime <= line.startSeconds) return [];

    return [{ ...line, endSeconds: Math.min(nextTime, line.startSeconds + MAX_CUE_SECONDS) }];
  });
}

/** Format the cue start for the cue picker. */
export function formatCueTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = (seconds % 60).toFixed(2).padStart(5, '0');

  return `${minutes}:${remainder}`;
}
