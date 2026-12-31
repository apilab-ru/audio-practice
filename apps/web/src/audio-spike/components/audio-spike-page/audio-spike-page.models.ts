export type ModelState = 'idle' | 'loading' | 'ready';

export type Phase = 'idle' | 'preview' | 'recording' | 'decoding';

export type SampleMode = 'microphone only' | 'with playback';

export interface Sample {
  mode: SampleMode;
  activity: string;
  output: string;
  cue: string;
  seconds: number;
}

export interface Result extends Sample {
  text: string;
  latencyMs: number;
}
