# 1. Phone audio and speech spike

## Purpose

Select an English recognition model and determine which practice modes can ship on phones.

## Requirements

- Use local recording, subtitle, and optional cover files for private measurement. Obtain permission before distributing the example as a catalog lesson.
- Run local English recognition in a Web Worker. Benchmark sherpa-onnx WebAssembly as the first candidate.
- Load the model before going offline. Keep the spike page open for the airplane-mode run. Verify offline cold starts in step 2B.
- Select a timed cue and play it on demand. Record a microphone-only sample or record during cue playback. Report the transcript, sample length, decode turnaround time, downloaded runtime and model bytes, and peak WASM heap capacity where available.
- Test playback and microphone capture together with and without headphones. Try speaking and singing along.
- Compare what the recognizer hears when the learner is silent, speaking, or singing. Record whether playback is mistaken for the learner.
- Choose the runtime and model assets for offline installation. Record each candidate's download size, peak memory if measurable, and scoring latency. Record the phones and browser versions used.

## Verification

- Run the recording and playback scenarios on a physical iPhone and Android phone.
- Run local recognition in airplane mode. Record crashes, unavailable measurements, and repeatable playback or microphone failures.
- Record the selected runtime and model version. Record acceptable size and latency targets and the release decision for each mode before implementing the offline model downloader. If karaoke is unreliable, document the limitation and prioritize Shadow and Repeat.

## Phone gate

Run this short check on the deployed lab before building the offline model installer.

- Load the pinned model on a physical iPhone and Android phone. Record whether the page reloads or crashes.
- Decode 20 phrases in a row with headphones. Record the turnaround and any failure.
- Compare opening the microphone for each phrase with keeping it open between phrases. Record the delay and any change in playback volume or quality.
- Practice both phrases of a demo lesson in Shadow and Repeat. Record whether the recording stops by itself after the phrase.
- Install the app and download a lesson. Close and reopen the app in airplane mode 10 times on the iPhone. Record each failure to open. The offline browser test failed intermittently in desktop WebKit on 2026-12-30, and the cause is unknown.
- Use these proposed limits until the project owner sets others: a download of up to 40 MB, a turnaround of up to 1.5 seconds for a 5-second phrase, and no page reload during the 20 phrases.
- Leave the singing and playback leakage comparison for Release 3.

## Run the spike

The first candidate uses sherpa-onnx 1.12.36 with the English int8 Zipformer Small model. Fetch the pinned [browser bundle](https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/tree/909bffc2f4de5447907a9fd25161dd1170324f1d) from the repository root.

```sh
mkdir -p apps/web/public/spike-model
model_base='https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/resolve/909bffc2f4de5447907a9fd25161dd1170324f1d'
for file in sherpa-onnx-asr.js sherpa-onnx-wasm-main-asr-small.js sherpa-onnx-wasm-main-asr-small.data sherpa-onnx-wasm-main-asr-small.wasm; do
  curl --fail --location --retry 2 "$model_base/$file" -o "apps/web/public/spike-model/$file" || break
done
npm exec nx -- dev @audio-practice/web
```

1. Open `/#/lab` on localhost, or serve it over trusted HTTPS for phones so the browser can grant microphone access.
2. Select a local audio file and its LRC subtitles. Select the cover if available.
3. Choose a cue and use **Play cue** to confirm the timestamps align with the recording.
4. Select **Load English model**, wait for **Model ready**, then select **Enable microphone**. Keep the page open and enable airplane mode.
5. Repeat the same cue with the speaker and with headphones. For each output, collect a mic-only baseline and playback samples while silent, speaking, and singing. Use the activity and output selectors to label each run.
6. Save the transcripts and timings before leaving the page. Record the phone, OS and browser versions, headphone type, whether the source singer appeared in silent runs, and any capture or playback failure. Repeat with the second phone.

## Measurements

The pinned model and runtime total 39,881,639 bytes. Heap capacity measures WebAssembly linear memory after decoding. Measure total browser memory separately where device tooling permits.

The private example loads 44 cues. The supplied audio file is 232.39 seconds long and the supplied LRC ends at 180.25 seconds. Use the supplied cue interval for the benchmark and check the alignment by listening on each phone.

In desktop Chromium 156 with a 390 px mobile viewport, the player sought to the first cue at 19.33 seconds. A synthetic microphone stream supplied the same spoken test phrase while the browser was offline. The worker recognized it with playback paused (168–176 ms turnaround) and with playback running (131–157 ms turnaround). Each sample was 2.71 seconds. Observed WASM heap capacity was 512 MiB. This setup measures the application path and cannot measure speaker leakage or phone memory use.

Desktop WebKit 27.2 passed the UI regression and decoded the same sample offline in 125 ms when the test sent it directly to the worker. Its headless environment rejected synthetic microphone activation.

The project owner confirmed that the lab works on a physical Android phone. The phone model, timings, and playback leakage results were not reported. For this spike, proceed on the owner's assumption that the lab also works on iPhone. Physical iPhone verification remains open.

The project owner specified headphones for phone practice checks. Record the speaker comparison separately to measure playback leakage and document unsupported configurations.

The release decision for each practice mode remains open. Record the download budget, acceptable turnaround, and phone results before approving either mode for release.
