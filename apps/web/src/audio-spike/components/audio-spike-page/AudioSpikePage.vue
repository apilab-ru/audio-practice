<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { formatCueTime, parseSpikeCues, type SpikeCue } from '../../models/cues';
import { openSpikeMicrophone, type SpikeMicrophone } from '../../speech/microphone';

type ModelState = 'idle' | 'loading' | 'ready';
type Phase = 'idle' | 'preview' | 'recording' | 'decoding';
type SampleMode = 'microphone only' | 'with playback';

interface Sample {
  mode: SampleMode;
  activity: string;
  output: string;
  cue: string;
  seconds: number;
}

interface Result extends Sample {
  text: string;
  latencyMs: number;
}

type WorkerReply =
  | { type: 'ready'; bytes: number }
  | { type: 'result'; text: string; heapBytes?: number }
  | { type: 'error'; message: string };

const audio = ref<HTMLAudioElement>();
const audioUrl = ref('');
const coverUrl = ref('');
const audioName = ref('');
const subtitleName = ref('');
const cues = ref<SpikeCue[]>([]);
const cueIndex = ref(0);
const duration = ref(0);
const modelState = ref<ModelState>('idle');
const modelBytes = ref(0);
const heapBytes = ref(0);
const micReady = ref(false);
const micOpening = ref(false);
const phase = ref<Phase>('idle');
const activity = ref('Speaking');
const output = ref('Phone speaker');
const error = ref('');
const results = ref<Result[]>([]);

const selectedCue = computed(() => cues.value[cueIndex.value]);
const busy = computed(() => phase.value === 'recording' || phase.value === 'decoding');
const cueReady = computed(() =>
  Boolean(duration.value && selectedCue.value && selectedCue.value.endSeconds <= duration.value),
);
const canRecord = computed(() => cueReady.value && micReady.value && modelState.value === 'ready');

let worker: Worker | undefined;
let mic: SpikeMicrophone | undefined;
let pending: Sample | undefined;
let timer: number | undefined;
let loadTimer: number | undefined;
let workerStartedAt = 0;
let chunks: Float32Array<ArrayBuffer>[] = [];
let disposed = false;

/** Read the local file selected by a file input. */
function pickedFile(event: Event): File | undefined {
  return (event.currentTarget as HTMLInputElement).files?.[0];
}

/** Replace the recording with a browser-local file URL. */
function loadAudio(event: Event): void {
  const file = pickedFile(event);
  if (!file) return;

  stopPreview();
  URL.revokeObjectURL(audioUrl.value);
  duration.value = 0;
  audioName.value = file.name;
  audioUrl.value = URL.createObjectURL(file);
  error.value = '';
}

/** Load the optional cover as a browser-local file URL. */
function loadCover(event: Event): void {
  const file = pickedFile(event);
  if (!file) return;

  URL.revokeObjectURL(coverUrl.value);
  coverUrl.value = URL.createObjectURL(file);
}

/** Read LRC text locally and offer the supplied cues in timestamp order. */
async function loadCues(event: Event): Promise<void> {
  const file = pickedFile(event);
  if (!file) return;

  stopPreview();
  subtitleName.value = file.name;
  error.value = '';

  try {
    cueIndex.value = 0;
    cues.value = parseSpikeCues(await file.text());

    if (!cues.value.length) {
      error.value = 'No timed lines found in this LRC file.';
    }
  } catch (cause) {
    showError(cause);
  }
}

/** Record media duration after the player reads the file metadata. */
function updateDuration(): void {
  duration.value = audio.value?.duration ?? 0;
}

/** Show a capture or playback error in the page. */
function showError(cause: unknown): void {
  error.value = cause instanceof Error ? cause.message : String(cause);
}

/** Track the worker response and collect each completed measurement. */
function receiveWorkerReply({ data }: MessageEvent<WorkerReply>): void {
  if (data.type === 'ready') {
    window.clearTimeout(loadTimer);
    modelBytes.value = data.bytes;
    modelState.value = 'ready';
  }

  if (data.type === 'result' && pending) {
    heapBytes.value = Math.max(data.heapBytes ?? 0, heapBytes.value);
    results.value.unshift({
      ...pending,
      text: data.text,
      latencyMs: Math.round(performance.now() - workerStartedAt),
    });
    pending = undefined;
    phase.value = 'idle';
  }

  if (data.type === 'error') {
    closeWorker(data.message);
  }
}

/** Release a failed worker so its model load can be retried. */
function closeWorker(message: string): void {
  window.clearTimeout(loadTimer);
  worker?.terminate();
  worker = undefined;
  pending = undefined;
  modelState.value = 'idle';
  phase.value = 'idle';
  showError(message);
}

/** Load the same-origin runtime and model before recording offline. */
function prepareModel(): void {
  modelState.value = 'loading';
  error.value = '';

  try {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    worker = new Worker(new URL('audio-spike-recognizer.js', base));
    worker.onmessage = receiveWorkerReply;
    worker.onerror = (event): void => closeWorker(event.message || 'The speech worker failed.');
    loadTimer = window.setTimeout(() => closeWorker('The model load timed out.'), 90_000);
    worker.postMessage({ type: 'prepare', baseUrl: new URL('spike-model/', base).href });
  } catch (cause) {
    closeWorker(cause instanceof Error ? cause.message : String(cause));
  }
}

/** Enable a microphone during user activation and collect only during an active sample. */
async function enableMicrophone(): Promise<void> {
  micOpening.value = true;
  error.value = '';

  try {
    const activeMic = await openSpikeMicrophone((samples): void => {
      if (phase.value === 'recording') chunks.push(samples);
    });

    if (disposed) {
      activeMic.close();

      return;
    }

    mic = activeMic;
    micReady.value = true;
  } catch (cause) {
    showError(cause);
  } finally {
    micOpening.value = false;
  }
}

/** Close the hardware stream. */
function disableMicrophone(): void {
  mic?.close();
  mic = undefined;
  micReady.value = false;
}

/** Stop an active cue preview. */
function stopPreview(): void {
  if (phase.value !== 'preview') return;

  window.clearTimeout(timer);
  audio.value?.pause();
  phase.value = 'idle';
}

/** Play the selected cue for its configured sample length. */
async function previewCue(): Promise<void> {
  const cue = selectedCue.value;
  const player = audio.value;
  if (!player || !cue) return;

  stopPreview();
  error.value = '';
  phase.value = 'preview';
  player.currentTime = cue.startSeconds;

  try {
    await player.play();

    if (phase.value === 'preview') {
      timer = window.setTimeout(stopPreview, (cue.endSeconds - cue.startSeconds) * 1000);
    }
  } catch (cause) {
    if (phase.value === 'preview') {
      stopPreview();
      showError(cause);
    }
  }
}

/** Record the same timed window with the song playing or paused. */
async function record(mode: SampleMode): Promise<void> {
  const cue = selectedCue.value;
  const player = audio.value;
  if (!cue || !player || !mic || !worker) return;

  stopPreview();
  player.pause();
  error.value = '';
  chunks = [];
  pending = { mode, activity: activity.value, output: output.value, cue: cue.text, seconds: 0 };
  phase.value = 'recording';
  timer = window.setTimeout(finishSample, (cue.endSeconds - cue.startSeconds) * 1000);

  if (mode === 'with playback') {
    player.currentTime = cue.startSeconds;

    try {
      await player.play();
    } catch (cause) {
      if (phase.value === 'recording') {
        window.clearTimeout(timer);
        phase.value = 'idle';
        pending = undefined;
        chunks = [];
        showError(cause);
      }
    }
  }
}

/** Send the captured microphone samples to the worker and start measuring turnaround time. */
function finishSample(): void {
  if (phase.value !== 'recording' || !mic || !worker || !pending) return;

  window.clearTimeout(timer);
  phase.value = 'decoding';
  workerStartedAt = performance.now();
  audio.value?.pause();
  const samples = new Float32Array(chunks.reduce((count, part) => count + part.length, 0));
  let offset = 0;

  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }

  chunks = [];

  if (!samples.length) {
    pending = undefined;
    phase.value = 'idle';
    showError('The microphone returned no samples. Re-enable it and try again.');

    return;
  }

  pending.seconds = samples.length / mic.sampleRate;
  worker.postMessage({ type: 'decode', samples, sampleRate: mic.sampleRate }, [samples.buffer]);
}

/** Format byte counts for the benchmark display. */
function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(2);
}

onUnmounted((): void => {
  disposed = true;
  window.clearTimeout(timer);
  window.clearTimeout(loadTimer);
  audio.value?.pause();
  disableMicrophone();
  worker?.terminate();
  URL.revokeObjectURL(audioUrl.value);
  URL.revokeObjectURL(coverUrl.value);
});
</script>

<template>
  <main class="spike-page">
    <header class="spike-header">
      <h1>Audio practice lab</h1>
      <p>Compare what the microphone recognizes with the song playing and paused.</p>
    </header>

    <section class="spike-section" aria-labelledby="recording-heading">
      <h2 id="recording-heading">Test recording</h2>
      <div class="spike-fields">
        <label>
          Audio file
          <input type="file" accept="audio/*,.m4a" :disabled="busy" @change="loadAudio" />
        </label>
        <label>
          Timed subtitles (.lrc)
          <input type="file" accept=".lrc,.txt,text/plain" :disabled="busy" @change="loadCues" />
        </label>
        <label>
          Cover image (optional)
          <input type="file" accept="image/*" @change="loadCover" />
        </label>
      </div>
      <div v-if="audioUrl || coverUrl" class="spike-track">
        <img v-if="coverUrl" :src="coverUrl" alt="Album cover" />
        <div v-if="audioUrl">
          <p>{{ audioName }}</p>
          <audio
            ref="audio"
            :src="audioUrl"
            preload="metadata"
            @loadedmetadata="updateDuration"
            @error="showError('This browser could not play the selected file.')"
          />
        </div>
      </div>
      <label v-if="cues.length" class="spike-cue">
        Subtitle cue
        <select v-model="cueIndex" :disabled="busy" @change="stopPreview">
          <option v-for="(cue, index) in cues" :key="index" :value="index">
            {{ formatCueTime(cue.startSeconds) }} · {{ cue.text }}
          </option>
        </select>
      </label>
      <p v-if="selectedCue">{{ selectedCue.text }}</p>
      <p v-if="subtitleName">{{ cues.length }} timed cues loaded</p>
      <button type="button" :disabled="!cueReady || busy" @click="previewCue">Play cue</button>
    </section>

    <section class="spike-section" aria-labelledby="capture-heading">
      <h2 id="capture-heading">Speech test</h2>
      <div class="spike-actions">
        <button type="button" :disabled="modelState !== 'idle'" @click="prepareModel">
          {{
            modelState === 'loading'
              ? 'Loading model…'
              : modelState === 'ready'
                ? 'Model ready'
                : 'Load English model'
          }}
        </button>
        <button v-if="micReady" type="button" :disabled="busy" @click="disableMicrophone">
          Disable microphone
        </button>
        <button v-else type="button" :disabled="micOpening" @click="enableMicrophone">
          Enable microphone
        </button>
      </div>
      <p v-if="modelBytes">Runtime and model download · {{ megabytes(modelBytes) }} MB</p>
      <p v-if="heapBytes">Peak observed WASM heap capacity · {{ megabytes(heapBytes) }} MB</p>
      <p v-if="modelState === 'ready' && micReady && cueReady">
        Model and microphone ready. Keep this page open for the airplane-mode test.
      </p>
      <div class="spike-fields">
        <label>
          Audio output
          <select v-model="output" :disabled="busy">
            <option>Phone speaker</option>
            <option>Headphones</option>
          </select>
        </label>
        <label>
          Learner activity
          <select v-model="activity" :disabled="busy">
            <option>Speaking</option>
            <option>Singing</option>
            <option>Silent</option>
          </select>
        </label>
      </div>
      <div class="spike-actions">
        <button type="button" :disabled="!canRecord || busy" @click="record('microphone only')">
          Record mic only
        </button>
        <button type="button" :disabled="!canRecord || busy" @click="record('with playback')">
          Record with playback
        </button>
        <button v-if="phase === 'recording'" type="button" @click="finishSample">End sample</button>
      </div>
      <p v-if="phase === 'recording'" role="status">Recording…</p>
      <p v-if="phase === 'decoding'" role="status">Recognizing locally…</p>
      <p v-if="error" role="alert">{{ error }}</p>
    </section>

    <section v-if="results.length" class="spike-section" aria-labelledby="results-heading">
      <h2 id="results-heading">Transcripts</h2>
      <ul class="spike-results" aria-live="polite">
        <li v-for="(result, index) in results" :key="index">
          <p>
            <strong>{{ result.text || 'No words recognized' }}</strong>
          </p>
          <p>Expected · {{ result.cue }}</p>
          <p>{{ result.output }} · {{ result.activity }} · {{ result.mode }}</p>
          <p>{{ result.seconds.toFixed(2) }} s captured · {{ result.latencyMs }} ms turnaround</p>
        </li>
      </ul>
    </section>
  </main>
</template>

<style src="./audio-spike-page.css"></style>
