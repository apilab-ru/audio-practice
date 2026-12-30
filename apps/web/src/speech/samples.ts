export type Samples = Float32Array<ArrayBuffer>;

/** Join the recorded blocks into one buffer. */
export function joinSamples(blocks: Samples[]): Samples {
  const samples = new Float32Array(blocks.reduce((count, block) => count + block.length, 0));
  let offset = 0;

  for (const block of blocks) {
    samples.set(block, offset);
    offset += block.length;
  }

  return samples;
}
