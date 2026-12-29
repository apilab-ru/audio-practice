# Audio Practice implementation plan

## Goal

Ship a mobile-friendly Vue app that lets learners download a song, practice speaking along with it, and see which words the app recognized. Build and deploy the Vue frontend, Python API, and database as a full-stack portfolio project.

## Stack

| Area | Choice |
| --- | --- |
| Web | Vue 3, TypeScript, Vite, Vue Router, and a service worker for offline use |
| API and processing | Python, FastAPI, Pydantic, and a separate worker that claims upload jobs from PostgreSQL |
| Data | PostgreSQL, SQLAlchemy, and Alembic for catalog records, upload jobs, and subtitle cues |
| Media | A persistent server volume for audio, IndexedDB for offline progress and download metadata, and a service worker cache with support for audio range requests |
| Speech | Benchmark sherpa-onnx WebAssembly with an English model in a Web Worker |
| Delivery | Nx targets, Vitest, Playwright, pytest, CI, and Docker Compose behind HTTPS on the VPS |

## Build order

### 1. Prove the audio flow on phones

- Use one prepared song or section with permission to distribute the recording and subtitles.
- On a physical iPhone and Android phone, verify playback and microphone capture together with and without headphones. Measure whether the recognizer hears the learner or the singer. Try both speaking and singing along.
- Measure download size, memory use, and scoring latency for the local model in airplane mode. If karaoke recognition is unreliable, keep that limitation visible and prioritize the offline Shadow and Repeat release while improving karaoke scoring.

### 2. Ship the catalog and offline downloads

- Seed a few prepared songs. Each entry has a stable ID, title, artist, album, genres, duration, version, audio file, and cues with text, start time, and end time.
- Serve catalog search, package details, and audio from FastAPI. Search title and artist and filter by album or genre.
- Download the song, cues, and English model while online. Reuse the model across songs, report interrupted downloads, and show **Ready offline** only when the required files are present. Support removing downloads and recovering if browser storage was cleared.
- Close the browser, enable airplane mode, reopen the app, and verify that the installed PWA can load a downloaded lesson, seek within the audio, and resume progress.

### 3. Build Shadow and Repeat

- Play the original recording between the cue start and end while showing subtitles. Stop playback, keep the subtitle visible, and open the mic for the learner to repeat it.
- Compare the transcript with the expected phrase by word. Distinguish missing, unexpected, and different words. Offer retry, replay, and skip. Treat silence or unusable audio as a retry state.
- Save attempts and the current cue locally. Describe the result as word matching.

### 4. Build Karaoke

- Play the original track continuously, highlight the active cue, and capture the learner's microphone during playback.
- Associate transcripts with cue time windows and show line-by-line results after the session. Let the learner repeat a difficult cue in Shadow and Repeat.
- Verify scoring with headphones and record mobile limitations. Both modes should be usable offline with the app open. Locked-screen scoring is outside v1.

### 5. Publish user uploads to the shared catalog

1. Upload the audio to FastAPI, save it to the server, and record its status. Read title, artist, album, genre, and duration from the file when available. Ask the uploader to confirm permission to share the recording and subtitles publicly and for offline download.
2. Use authenticated Discogs Database Search from the worker to enrich release metadata. Search by track and artist, use album when available, and inspect the release tracklist before attaching an album, genre, style, or year. Keep the Discogs release ID and source link. Show linked Discogs attribution and honor the API freshness and storage terms. Use uploader-supplied metadata in offline packages.
3. Match timed subtitles by title and artist, then album or version and duration. Search prepared catalog entries first. Any external lyrics source must permit the intended sharing and offline use. Attach a clear match automatically. If there is no clear match, ask the uploader to correct or enter title and artist, with optional album or version, and retry against the existing upload. No preview step.
4. If matching still fails, offer an `.srt` upload and explain that each cue should contain one phrase with start and end timestamps timed to their recording. Validate syntax, cue order, and times against audio duration. Report errors by cue number.
5. Publish the playable entry to the shared catalog when the recording, subtitles, and sharing permissions are in place. Pending or failed uploads should stay out of public search. Provide a way to withdraw an upload from the catalog.

Suggested subtitle upload copy

> We couldn’t find timed subtitles for this recording. Upload an `.srt` file timed to your audio. Use one phrase per cue and include when it starts and ends.

```srt
1
00:00:12,500 --> 00:00:15,200
I’ll meet you by the station.
```

### 6. Verify and deploy

- Exercise the job flow for clear matches, ambiguous metadata, invalid SRT, worker retry, and public visibility only after successful processing.
- Add a Playwright flow using a predictable test transcript. Verify real microphone behavior separately on phones.
- Deploy frontend, API, worker, database, and persistent media behind HTTPS. Include the live demo, local setup, and an airplane-mode walkthrough in the README.

## References

- [Discogs Database Search](https://www.discogs.com/developers/#page:database,header:database-search)
- [Discogs API terms](https://support.discogs.com/hc/en-us/articles/360009334593-API-Terms-of-Use)
- [sherpa-onnx WebAssembly demos](https://k2-fsa.github.io/sherpa/onnx/wasm/hf-spaces.html)
- [Service worker media range requests](https://web.dev/articles/sw-range-requests)
