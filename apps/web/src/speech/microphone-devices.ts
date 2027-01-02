const PREFERENCE_KEY = 'audio-practice-microphone';

/** Read the chosen input, or use the system default. */
export function readMicrophonePreference(): string {
  try {
    return localStorage.getItem(PREFERENCE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Save the input in this browser. An empty ID selects the system default. */
export function saveMicrophonePreference(deviceId: string): void {
  if (deviceId) {
    localStorage.setItem(PREFERENCE_KEY, deviceId);
  } else {
    localStorage.removeItem(PREFERENCE_KEY);
  }
}

/** Ask the browser for the default microphone or one specific input. */
export function requestMicrophoneStream(deviceId = ''): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: false,
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      ...(deviceId && { deviceId: { exact: deviceId } }),
    },
  });
}

/** Release the hardware behind a stream. */
export function stopMicrophoneStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

/** Explain a rejected microphone request in terms the learner can act on. */
export function describeMicrophoneProblem(cause: unknown, deviceId = ''): Error {
  const name = cause instanceof Error ? cause.name : '';

  if (name === 'NotAllowedError') {
    return new Error('Allow microphone access in your browser, then try again.');
  }

  if (deviceId && (name === 'NotFoundError' || name === 'OverconstrainedError')) {
    return new Error(
      'The selected microphone is unavailable. Reconnect it or choose one in Settings.',
    );
  }

  if (name === 'NotFoundError') {
    return new Error('No microphone was found. Connect one, then try again.');
  }

  return cause instanceof Error ? cause : new Error('The microphone could not be opened.');
}

/** List actual microphone inputs once the browser makes their information available. */
export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();

  return devices.filter(
    ({ kind, deviceId }) =>
      kind === 'audioinput' && deviceId && deviceId !== 'default' && deviceId !== 'communications',
  );
}

/** Request access and read the list while browsers with temporary permission expose it. */
export async function revealMicrophones(): Promise<MediaDeviceInfo[]> {
  const stream = await requestMicrophoneStream();

  try {
    return await listMicrophones();
  } finally {
    stopMicrophoneStream(stream);
  }
}
