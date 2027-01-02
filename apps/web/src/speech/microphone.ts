import type { Samples } from './samples';

const START_TIMEOUT_MS = 5_000;
const RECOVERY_TIMEOUT_MS = 2_000;
const MAX_RECOVERIES = 3;

export interface MicrophoneCapture {
  sampleRate: number;
  stop: () => void;
}

export type OpenMicrophone = (
  receive: (samples: Samples) => void,
  interrupted: () => void,
) => Promise<MicrophoneCapture>;

export interface Microphone {
  /**
   * Open the hardware stream and deliver samples until the capture stops.
   * Reports an interruption only when the microphone cannot be reconnected.
   */
  open: OpenMicrophone;
  /** Prepare audio processing during a tap, before the stream opens. */
  wake: () => void;
  close: () => void;
}

/** Fail when the browser keeps audio processing suspended. */
async function startContext(context: AudioContext, timeoutMs: number): Promise<void> {
  let timer: number | undefined;

  try {
    await Promise.race([
      context.resume(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          (): void => reject(new Error('The microphone did not start. Try again.')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
}

/** Ask the browser for the microphone. */
function requestStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: false,
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
}

/** Release the hardware behind a stream. */
function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

/** Explain a rejected microphone request in terms the learner can act on. */
function describeProblem(cause: unknown): Error {
  if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
    return new Error('Allow microphone access in your browser, then try again.');
  }

  if (cause instanceof DOMException && cause.name === 'NotFoundError') {
    return new Error('No microphone was found. Connect one, then try again.');
  }

  return cause instanceof Error ? cause : new Error('The microphone could not be opened.');
}

/** Prepare a microphone. Call this during a tap so that iOS allows audio processing. */
export function createMicrophone(): Microphone {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Open the app over HTTPS or localhost to use the microphone.');
  }

  let context: AudioContext | undefined;
  let worklet: Promise<void> | undefined;

  /** Reuse audio processing, or create it again after a failure. */
  const prepareContext = (): AudioContext => {
    context ??= new AudioContext();

    return context;
  };

  /** Drop audio processing that failed, so that the next attempt does not reuse it. */
  const discardContext = (): void => {
    void context?.close().catch((): undefined => undefined);
    context = undefined;
    worklet = undefined;
  };

  /** Load the capture processor ahead of recording when the context is available. */
  const prepareWorklet = (audio: AudioContext): Promise<void> => {
    worklet ??= audio.audioWorklet
      .addModule(`${import.meta.env.BASE_URL}speech-microphone.js`)
      .catch((cause: unknown): never => {
        if (context === audio) worklet = undefined;

        throw cause;
      });

    return worklet;
  };

  const wake = (): void => {
    const audio = prepareContext();
    void audio.resume().catch((): undefined => undefined);
    void prepareWorklet(audio).catch((): undefined => undefined);
  };

  const open: OpenMicrophone = async (receive, interrupted) => {
    const audio = prepareContext();
    let stream: MediaStream | undefined;

    try {
      stream = await requestStream();
      await startContext(audio, START_TIMEOUT_MS);
      await prepareWorklet(audio);
    } catch (cause) {
      if (stream) stopStream(stream);

      discardContext();
      throw describeProblem(cause);
    }

    const node = new AudioWorkletNode(audio, 'speech-microphone');
    let input = stream;
    let source: MediaStreamAudioSourceNode;
    let stopped = false;
    let recovering = false;
    let recoveries = 0;

    const inputEnded = (): boolean =>
      input.getTracks().some(({ readyState }) => readyState === 'ended');

    /** Connect a stream to the running capture. */
    const connect = (next: MediaStream): void => {
      input = next;
      input.getTracks().forEach((track) => track.addEventListener('ended', recover));
      source = audio.createMediaStreamSource(input);
      source.connect(node);
    };

    const disconnect = (): void => {
      input.getTracks().forEach((track) => track.removeEventListener('ended', recover));
      stopStream(input);
      source.disconnect();
    };

    /** Phones interrupt capture when headphones or other apps change the sound. Reconnect it. */
    async function recover(): Promise<void> {
      if (stopped || recovering || (audio.state === 'running' && !inputEnded())) return;

      recovering = true;
      recoveries += 1;
      console.warn(
        `Microphone interruption ${recoveries}: audio is ${audio.state}, input ${inputEnded() ? 'ended' : 'is live'}.`,
      );

      try {
        if (recoveries > MAX_RECOVERIES) throw new Error('The microphone keeps failing.');

        if (inputEnded()) {
          disconnect();
          const next = await requestStream();

          if (stopped) {
            stopStream(next);

            return;
          }

          connect(next);
        }

        await startContext(audio, RECOVERY_TIMEOUT_MS);
      } catch {
        if (stopped) return;

        discardContext();
        interrupted();

        return;
      }

      recovering = false;
      // The sound can change again while the microphone reconnects.
      void recover();
    }

    node.port.onmessage = ({ data }: MessageEvent<Samples>): void => receive(data);
    node.connect(audio.destination);
    connect(stream);
    audio.addEventListener('statechange', recover);
    void recover();

    return {
      sampleRate: audio.sampleRate,
      stop: (): void => {
        stopped = true;
        audio.removeEventListener('statechange', recover);
        node.port.onmessage = null;
        node.port.close();
        disconnect();
        node.disconnect();
      },
    };
  };

  // Audio processing must start during the tap that prepares the microphone.
  prepareContext();

  return { open, wake, close: discardContext };
}
