import type { Samples } from './samples';

const START_TIMEOUT_MS = 5_000;

export interface MicrophoneCapture {
  sampleRate: number;
  stop: () => void;
}

export interface Microphone {
  /** Open the hardware stream and deliver samples until the capture stops. */
  open: (
    receive: (samples: Samples) => void,
    interrupted: () => void,
  ) => Promise<MicrophoneCapture>;
  /** Resume audio processing during a tap, before the stream opens. */
  wake: () => void;
  close: () => void;
}

/** Fail when the browser keeps audio processing suspended. */
async function startContext(context: AudioContext): Promise<void> {
  let timer: number | undefined;

  try {
    await Promise.race([
      context.resume(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          (): void => reject(new Error('The microphone did not start. Try again.')),
          START_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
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

  const context = new AudioContext();
  let worklet: Promise<void> | undefined;

  const wake = (): void => {
    void context.resume().catch((): undefined => undefined);
  };

  const open: Microphone['open'] = async (receive, interrupted) => {
    let stream: MediaStream | undefined;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      await startContext(context);
      worklet ??= context.audioWorklet.addModule(`${import.meta.env.BASE_URL}speech-microphone.js`);
      await worklet;
    } catch (cause) {
      worklet = undefined;
      stream?.getTracks().forEach((track) => track.stop());
      throw describeProblem(cause);
    }

    const tracks = stream.getTracks();
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'speech-microphone');
    const checkContext = (): void => {
      if (context.state !== 'running') interrupted();
    };
    node.port.onmessage = ({ data }: MessageEvent<Samples>): void => receive(data);
    tracks.forEach((track) => track.addEventListener('ended', interrupted));
    context.addEventListener('statechange', checkContext);
    source.connect(node);
    node.connect(context.destination);

    return {
      sampleRate: context.sampleRate,
      stop: (): void => {
        context.removeEventListener('statechange', checkContext);
        node.port.onmessage = null;
        node.port.close();
        source.disconnect();
        node.disconnect();
        tracks.forEach((track) => {
          track.removeEventListener('ended', interrupted);
          track.stop();
        });
      },
    };
  };

  return {
    open,
    wake,
    close: (): void => {
      void context.close().catch((): undefined => undefined);
    },
  };
}
