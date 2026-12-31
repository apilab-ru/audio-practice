export const speechModelFiles: Readonly<Record<string, string>> = {
  '/spike-model/sherpa-onnx-asr.js': `
    class OfflineRecognizer {
      handle = 1;
      createStream() { return { acceptWaveform() {}, free() {} }; }
      decode() {}
      getResult() { return { text: 'Practice this phrase.' }; }
    }
  `,
  '/spike-model/sherpa-onnx-wasm-main-asr-small.js': 'self.Module.onRuntimeInitialized();',
  '/spike-model/sherpa-onnx-wasm-main-asr-small.data': 'test model',
  '/spike-model/sherpa-onnx-wasm-main-asr-small.wasm': 'test runtime',
};
