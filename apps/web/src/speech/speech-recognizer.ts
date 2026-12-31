const LOAD_TIMEOUT_MS = 90_000;
const DECODE_TIMEOUT_MS = 30_000;

type WorkerReply =
  | { type: 'ready'; bytes: number }
  | ({ type: 'result' } & RecognizedPhrase)
  | { type: 'error'; message: string };

export interface RecognizedPhrase {
  text: string;
  heapBytes?: number;
  tokens?: string[];
  timestamps?: number[];
}

export type RecognizeSpeech = (
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
) => Promise<RecognizedPhrase>;

export interface SpeechRecognizer {
  /** Load the runtime and model once and report their size in bytes. */
  prepare: () => Promise<number>;
  recognize: RecognizeSpeech;
  close: () => void;
}

/** Recognize English phrases in a Web Worker. A failed worker is replaced on the next call. */
export function createSpeechRecognizer(
  model: 'tinyasr' | 'zipformer' = 'tinyasr',
): SpeechRecognizer {
  let worker: Worker | undefined;
  let ready: Promise<number> | undefined;
  let rejectPending: ((cause: Error) => void) | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const reset = (cause: Error): void => {
    worker?.terminate();
    worker = undefined;
    ready = undefined;
    rejectPending?.(cause);
    rejectPending = undefined;
  };

  const request = (
    message: object,
    transfer: Transferable[],
    timeoutMs: number,
  ): Promise<WorkerReply> =>
    new Promise<WorkerReply>((resolve, reject) => {
      if (!worker || rejectPending) {
        reject(new Error('Speech recognition is busy. Try again.'));

        return;
      }

      const timer = window.setTimeout(
        (): void => reset(new Error('Speech recognition took too long. Try again.')),
        timeoutMs,
      );
      rejectPending = (cause): void => {
        window.clearTimeout(timer);
        reject(cause);
      };
      worker.onerror = (event): void =>
        reset(new Error(event.message || 'Speech recognition stopped. Try again.'));
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>): void => {
        if (data.type === 'error') {
          reset(new Error(data.message));

          return;
        }

        window.clearTimeout(timer);
        rejectPending = undefined;
        resolve(data);
      };
      worker.postMessage(message, transfer);
    });

  const load = async (): Promise<number> => {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    const tinyasr = model === 'tinyasr';
    worker = new Worker(
      new URL(tinyasr ? 'speech-recognizer.js' : 'zipformer-recognizer.js', base),
    );
    const reply = await request(
      { type: 'prepare', baseUrl: new URL(tinyasr ? 'tinyasr-model/' : 'spike-model/', base).href },
      [],
      LOAD_TIMEOUT_MS,
    );

    return reply.type === 'ready' ? reply.bytes : 0;
  };

  const prepare = (): Promise<number> => {
    ready ??= load().catch((cause: unknown): never => {
      ready = undefined;
      throw cause;
    });

    return ready;
  };

  const decode: RecognizeSpeech = async (samples, sampleRate) => {
    await prepare();
    const reply = await request(
      { type: 'decode', samples, sampleRate },
      [samples.buffer],
      DECODE_TIMEOUT_MS,
    );

    return reply.type === 'result' ? reply : { text: '' };
  };

  return {
    prepare,
    // A skipped phrase can still be decoding, so the next one waits for it.
    recognize: (samples, sampleRate): Promise<RecognizedPhrase> => {
      const result = queue.then(() => decode(samples, sampleRate));
      queue = result.catch((): undefined => undefined);

      return result;
    },
    close: (): void => reset(new Error('Speech recognition was closed.')),
  };
}
