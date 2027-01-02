const assets = ['tinyasr.wasm', 'en-es-it-pt.tzf.gz', 'silero_vad.onnx.gz'];
const sampleRateHz = 16000;
const errorBytes = 512;
const decoder = new TextDecoder();
let runtime;
let model;

/** Read a NUL-terminated string from the model's memory. */
function readString(pointer) {
  const memory = new Uint8Array(runtime.memory.buffer);

  return decoder.decode(memory.subarray(pointer, memory.indexOf(0, pointer)));
}

/** Copy bytes into the runtime and release them after the call. */
function withBytes(bytes, run) {
  const pointer = runtime.tinyasr_alloc(bytes.byteLength);
  new Uint8Array(runtime.memory.buffer, pointer, bytes.byteLength).set(bytes);

  try {
    return run(pointer, bytes.byteLength);
  } finally {
    runtime.tinyasr_dealloc(pointer, bytes.byteLength);
  }
}

/** Fetch a model asset and unpack it if gzip-compressed. */
async function loadAsset(file, baseUrl) {
  const response = await fetch(new URL(file, baseUrl));

  if (
    !response.ok ||
    !response.body ||
    response.headers.get('content-type')?.startsWith('text/html')
  ) {
    throw new Error(`Could not load ${file} (${response.status}).`);
  }

  const body = new Uint8Array(await response.arrayBuffer());
  let bytes = body;

  // HTTP content decoding can already have unpacked a .gz file.
  if (file.endsWith('.gz') && body[0] === 0x1f && body[1] === 0x8b) {
    const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }

  return { bytes, downloadSize: body.byteLength };
}

/** Initialize the single-threaded TinyASR runtime and its speech detector. */
async function prepare(baseUrl) {
  const [wasm, weights, vad] = await Promise.all(assets.map((file) => loadAsset(file, baseUrl)));
  const { instance } = await WebAssembly.instantiate(wasm.bytes, {
    env: { now: () => performance.now() / 1000 },
  });
  runtime = instance.exports;
  const error = new Uint8Array(errorBytes);
  model = withBytes(error, (err, length) => {
    const handle = withBytes(weights.bytes, (weightsPtr, weightsSize) =>
      withBytes(vad.bytes, (vadPtr, vadSize) =>
        runtime.tinyasr_load(weightsPtr, weightsSize, vadPtr, vadSize, err, length),
      ),
    );

    if (!handle) throw new Error(readString(err) || 'Could not load TinyASR.');

    return handle;
  });
  self.postMessage({
    type: 'ready',
    bytes: wasm.downloadSize + weights.downloadSize + vad.downloadSize,
  });
}

/** Average input samples into the 16 kHz frames expected by TinyASR. */
function resample(samples, sourceRate) {
  if (sourceRate === sampleRateHz) return samples;

  const ratio = sourceRate / sampleRateHz;
  const result = new Float32Array(Math.floor((samples.length * sampleRateHz) / sourceRate));

  for (let index = 0; index < result.length; index += 1) {
    const start = index * ratio;
    const end = Math.min(samples.length, (index + 1) * ratio);
    let sum = 0;

    for (let input = Math.floor(start); input < end; input += 1) {
      const weight = Math.min(end, input + 1) - Math.max(start, input);
      sum += samples[input] * weight;
    }

    result[index] = sum / ratio;
  }

  return result;
}

/** Decode a complete phrase with a fresh English file session. */
function decode(sampleRate, samples) {
  const pcm = resample(samples, sampleRate);
  const language = new TextEncoder().encode('en\0');
  const file = withBytes(new Uint8Array(errorBytes), (err, length) => {
    const handle = withBytes(language, (pointer) =>
      runtime.tinyasr_file_new(model, pointer, 1, err, length),
    );

    if (!handle) throw new Error(readString(err) || 'Could not start TinyASR.');

    return handle;
  });

  try {
    const words = [];
    const drain = () => {
      for (
        let pointer = runtime.tinyasr_file_next(file);
        pointer;
        pointer = runtime.tinyasr_file_next(file)
      ) {
        words.push(...JSON.parse(readString(pointer)));
      }
    };
    const chunkSamples = 5 * sampleRateHz;

    for (let offset = 0; offset < pcm.length; offset += chunkSamples) {
      const chunk = pcm.subarray(offset, offset + chunkSamples);
      const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      withBytes(bytes, (pointer) => runtime.tinyasr_file_push(file, pointer, chunk.length));
      drain();
    }

    runtime.tinyasr_file_finish(file);
    drain();
    const text = words.map((word, index) => (index && !word.join ? ' ' : '') + word.text).join('');
    self.postMessage({
      type: 'result',
      text: text.trim(),
      heapBytes: runtime.memory.buffer.byteLength,
    });
  } finally {
    runtime.tinyasr_file_free(file);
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
