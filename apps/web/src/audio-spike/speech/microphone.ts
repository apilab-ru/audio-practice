export interface SpikeMicrophone {
  sampleRate: number;
  close: () => void;
}

/** Open a mono microphone stream and route its samples through a silent worklet. */
export async function openSpikeMicrophone(
  receive: (samples: Float32Array<ArrayBuffer>) => void,
): Promise<SpikeMicrophone> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Open the spike over trusted HTTPS or localhost to enable the microphone.');
  }

  const context = new AudioContext();
  const resume = context.resume();
  void resume.catch((): undefined => undefined);
  let stream: MediaStream | undefined;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    await resume;
    await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio-spike-microphone.js`);
    const node = new AudioWorkletNode(context, 'spike-microphone');
    const source = context.createMediaStreamSource(stream);
    const tracks = stream.getTracks();
    node.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>): void =>
      receive(data);
    source.connect(node);
    node.connect(context.destination);

    return {
      sampleRate: context.sampleRate,
      close: (): void => {
        source.disconnect();
        node.disconnect();
        node.port.close();
        tracks.forEach((track) => track.stop());
        void context.close();
      },
    };
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    void context.close();
    throw error;
  }
}
