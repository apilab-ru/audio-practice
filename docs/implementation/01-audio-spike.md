# 1. Phone audio and speech spike

## Purpose

Select an English recognition model and determine which practice modes can ship on phones.

## Requirements

- Use one prepared song or section with permission to distribute the recording and subtitles.
- Run local English recognition in a Web Worker. Benchmark sherpa-onnx WebAssembly as the first candidate.
- Test playback and microphone capture together with and without headphones. Try speaking and singing along.
- Compare what the recognizer hears when the learner is silent, speaking, or singing. Record whether playback is mistaken for the learner.
- Choose the runtime and model assets for offline installation. Record each candidate's download size, peak memory if measurable, and scoring latency. Record the phones and browser versions used.

## Verification

- Run the recording and playback scenarios on a physical iPhone and Android phone.
- Run local recognition in airplane mode. Record crashes, unavailable measurements, and repeatable playback or microphone failures.
- Record the selected runtime and model version. Record acceptable size and latency targets and the release decision for each mode before implementing the offline model downloader. If karaoke is unreliable, document the limitation and prioritize Shadow and Repeat.
