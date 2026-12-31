import { createSpeechRecognizer, type RecognizedPhrase } from '../../speech/speech-recognizer';

const SAMPLE_RATE = 16000;
const WINDOW_SECONDS = 12;
const OVERLAP_SECONDS = 1;
const TOKEN_SECONDS = 0.4;
const CUE_WORDS = 12;
const CUE_SECONDS = 6;
const MAX_SRT_BYTES = 256 * 1024;

interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** Mix the channels for one recognition window without copying the rest of the recording. */
function monoWindow(audio: AudioBuffer, start: number, end: number): Float32Array<ArrayBuffer> {
  const first = Math.round(start * SAMPLE_RATE);
  const last = Math.round(end * SAMPLE_RATE);
  const samples = new Float32Array(last - first);

  for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
    const input = audio.getChannelData(channel).subarray(first, last);

    for (let i = 0; i < input.length; i += 1) {
      samples[i] += input[i] / audio.numberOfChannels;
    }
  }

  return samples;
}

/** Turn Zipformer's space-prefixed subword tokens into timed words. */
function timedWords(result: RecognizedPhrase, offset: number): TimedWord[] {
  const { tokens, timestamps } = result;

  if (!result.text) return [];

  if (!tokens || !timestamps || tokens.length !== timestamps.length || !tokens.length) {
    throw new Error('Speech recognition did not return subtitle timings.');
  }

  const words: TimedWord[] = [];
  let word: TimedWord | undefined;

  for (const [index, token] of tokens.entries()) {
    const start = offset + timestamps[index];

    if (!token.trim()) continue;

    if (!word || token.startsWith(' ')) {
      word = { text: '', start, end: start };
      words.push(word);
    }

    word.text += token.trim();
    word.end = start + TOKEN_SECONDS;
  }

  return words;
}

/** Format a millisecond offset as an SRT timestamp. */
function timestamp(ms: number): string {
  const whole = Math.floor(ms / 1000);
  const hms = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
    .map((part): string => String(part).padStart(2, '0'))
    .join(':');

  return `${hms},${String(ms % 1000).padStart(3, '0')}`;
}

/** Create short, ordered SRT cues and keep their timings within the recording. */
function serializeSrt(words: TimedWord[], durationMs: number): string {
  const cues: string[] = [];
  let line: string[] = [];
  let start = 0;
  let end = 0;

  const finish = (): void => {
    cues.push(`${cues.length + 1}\n${timestamp(start)} --> ${timestamp(end)}\n${line.join(' ')}`);
    line = [];
  };

  for (const [index, word] of words.entries()) {
    const wordStart = Math.round(word.start * 1000);
    const nextStart = words[index + 1]?.start ?? Number.POSITIVE_INFINITY;
    const wordEnd = Math.min(durationMs, Math.round(Math.min(word.end, nextStart) * 1000));

    if (wordEnd <= wordStart) continue;

    if (
      line.length &&
      (line.length >= CUE_WORDS || wordEnd - start > CUE_SECONDS * 1000 || wordStart - end > 1000)
    ) {
      finish();
    }

    if (!line.length) start = wordStart;

    line.push(word.text);
    end = wordEnd;
  }

  if (line.length) finish();

  if (!cues.length) {
    throw new Error('No words were recognized. You can upload a timed SRT file.');
  }

  const text = cues.join('\n\n') + '\n';

  if (new TextEncoder().encode(text).length > MAX_SRT_BYTES) {
    throw new Error('The subtitle draft exceeded the SRT size limit.');
  }

  return text;
}

/** Decode a recording on the device and build a timed draft with Zipformer Small. */
export async function generateSubtitleDraft(
  recording: ArrayBuffer,
  durationMs: number,
  signal: AbortSignal,
): Promise<string> {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(recording).catch((): never => {
    throw new Error(
      'This browser could not decode the recording. You can upload a timed SRT file.',
    );
  });
  signal.throwIfAborted();
  const duration = Math.min(audio.duration, durationMs / 1000);
  const recognizer = createSpeechRecognizer('zipformer');
  const words: TimedWord[] = [];
  signal.addEventListener('abort', recognizer.close);

  try {
    for (let start = 0; start < duration; start += WINDOW_SECONDS) {
      const end = Math.min(duration, start + WINDOW_SECONDS);
      const offset = Math.max(0, start - OVERLAP_SECONDS);
      const samples = monoWindow(audio, offset, Math.min(duration, end + OVERLAP_SECONDS));
      const result = await recognizer.recognize(samples, SAMPLE_RATE);
      words.push(
        ...timedWords(result, offset).filter(
          (word): boolean => word.start >= start && word.start < end,
        ),
      );
    }

    return serializeSrt(words, Math.min(durationMs, Math.round(audio.duration * 1000)));
  } finally {
    signal.removeEventListener('abort', recognizer.close);
    recognizer.close();
  }
}
