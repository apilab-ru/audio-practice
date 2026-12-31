/* global OfflineRecognizer */
const assets = [
  'sherpa-onnx-asr.js',
  'sherpa-onnx-wasm-main-asr-small.js',
  'sherpa-onnx-wasm-main-asr-small.data',
  'sherpa-onnx-wasm-main-asr-small.wasm',
];

let recognizer;

/** Load the pinned model and instantiate the runtime with the same bytes that we measure. */
async function prepare(baseUrl) {
  const bytes = await Promise.all(
    assets.map(async (file) => {
      const response = await fetch(new URL(file, baseUrl));

      // A development server can answer a missing file with the app page.
      if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) {
        throw new Error(`Could not load ${file} (${response.status}).`);
      }

      return response.arrayBuffer();
    }),
  );
  const [api, runtime, data, wasmBinary] = bytes;

  await new Promise((resolve, reject) => {
    self.Module = {
      wasmBinary,
      getPreloadedPackage: () => data,
      onRuntimeInitialized: resolve,
      onAbort: (reason) => reject(new Error(String(reason))),
    };
    const scripts = [api, runtime].map((buffer) =>
      URL.createObjectURL(new Blob([buffer], { type: 'text/javascript' })),
    );

    try {
      importScripts(...scripts);
    } finally {
      scripts.forEach((url) => URL.revokeObjectURL(url));
    }
  });

  recognizer = new OfflineRecognizer(
    {
      modelConfig: {
        transducer: {
          encoder: '/transducer-encoder.onnx',
          decoder: '/transducer-decoder.onnx',
          joiner: '/transducer-joiner.onnx',
        },
        tokens: '/tokens.txt',
        numThreads: 1,
        provider: 'cpu',
      },
      decodingMethod: 'greedy_search',
    },
    self.Module,
  );

  if (!recognizer.handle) {
    throw new Error('The recognition model could not be initialized.');
  }

  self.postMessage({ type: 'ready', bytes: bytes.reduce((sum, file) => sum + file.byteLength, 0) });
}

/** Decode one window of audio and free its WASM stream after collecting the result. */
function decode(sampleRate, samples) {
  const stream = recognizer.createStream();

  try {
    stream.acceptWaveform(sampleRate, samples);
    recognizer.decode(stream);
    const { text, tokens, timestamps } = recognizer.getResult(stream);
    self.postMessage({
      type: 'result',
      text: text.trim(),
      tokens,
      timestamps,
      heapBytes: self.Module.HEAPU8?.byteLength,
    });
  } finally {
    stream.free();
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'prepare') {
      await prepare(data.baseUrl);
    } else {
      decode(data.sampleRate, data.samples);
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
