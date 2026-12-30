class SpeechMicrophone extends AudioWorkletProcessor {
  /** Copy the input channel to the page. The output remains silent. */
  process(inputs) {
    const channel = inputs[0]?.[0];

    if (channel?.length) {
      const samples = channel.slice();
      this.port.postMessage(samples, [samples.buffer]);
    }

    return true;
  }
}

registerProcessor('speech-microphone', SpeechMicrophone);
