# Audio Practice

[![Deploy](https://img.shields.io/github/actions/workflow/status/apilab-ru/audio-practice/ci.yml?branch=main&event=push&label=deploy)](https://github.com/apilab-ru/audio-practice/actions/workflows/ci.yml?query=branch%3Amain)

**Practice spoken English with songs. Try it at [record.apilab.ru](https://record.apilab.ru).**

Listen to a line of a song, say it back, and see which words the app heard. Speech
recognition runs in the browser, so a downloaded lesson also works without a
connection.

![Word results in Shadow and Repeat on desktop and on a phone](docs/images/shadow-and-repeat.png)

## What you can do

- **Shadow and Repeat.** Play one phrase and repeat it at your own pace. The app marks
  each word as matched, missing, or different, and shows what it heard instead. Retry the
  phrase, replay it, or move on. The app remembers where you stopped.
- **Karaoke.** Sing the whole song with the lyrics on screen. Words light up as the app
  recognizes them. At the end, see your share of matched words and the words you missed
  most often. Use headphones, or the microphone also hears the singer.
- **Catalog.** Search songs by title or artist, and filter them by album or genre.
- **Offline lessons.** Download a song with its subtitles and practice without a network.
- **Uploads.** Sign in with Google and add your own recording. The app looks up the
  release details and timed subtitles. You can also provide an SRT file.

The app works on a phone and on a computer, and can be installed as a PWA. Recognition can
mishear words, especially in singing, so treat the result as a hint.

## Practice in airplane mode

1. Open a song and select **Download for offline**.
2. Wait for **Ready offline**. The song, subtitles, and speech model are now on your device.
3. Turn on airplane mode and open the song from **Downloads**.
4. Select **Shadow and Repeat**, **Karaoke**, or a subtitle line.

## Stack

Vue 3, TypeScript, and a service worker on the web. FastAPI, PostgreSQL, and a Python worker
on the server. TinyASR and [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) in WebAssembly for
practice and subtitle drafts. Nx, Playwright, and Docker Compose for checks and delivery.

## Documentation

- [Functionality](docs/FUNCTIONALITY.md): how the app behaves, rule by rule
- [Development](docs/DEVELOPMENT.md): local setup, API, uploads, and subtitles
- [Deployment](docs/DEPLOYMENT.md): server setup, updates, backups, and monitoring
- [Repository conventions](docs/CONVENTIONS.md) and [agent instructions](AGENTS.md)
- [Conversation summary](docs/DISCUSSION_SUMMARY.md): early decisions and research
