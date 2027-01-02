# Development

Use Node.js 24 and npm. Run the checks through Nx. See the
[check table](./CONVENTIONS.md#local-checks). CI runs the same checks on each push
and pull request.

```sh
npm ci
npm exec nx -- show projects
npm run dev:web
npm exec nx -- build @audio-practice/web
```

## Catalog API

Use Python 3.9 or later and install the PostgreSQL command-line tools. Run
these commands from the repository root. The example environment points to
the project database managed by `npm run db:up`.

```sh
cp -n .env.example .env
set -a
source .env
set +a
```

Edit the ignored `.env` for your local setup. Source it in each terminal
before starting the API, worker, or web app. Restart those processes after
changing their environment.

```sh
python3 -m venv .venv
.venv/bin/pip install -r apps/api/requirements-dev.txt
npm run db:up
npm run db:migrate
PYTHONPATH=apps/api .venv/bin/python -m audio_practice.seed
```

`npm run db:up` starts PostgreSQL and creates the `audio_practice` database on
first run. It uses a Unix socket on port 55433 and stores data under
`tmp/dev-db`. Run `npm run db:down` to stop it and keep the data for the next
run. If you use your own PostgreSQL instance, set `DATABASE_URL` to that database.

Run `npm run db:migrate` again after you get code with a new migration. It applies
only the missing migrations. Production runs them during each deployment.

With PostgreSQL running, start the API, web app, and upload worker together from the repository root. Install FFmpeg for the worker.

```sh
npm run dev
```

Use `npm run dev:api` for the API alone or `npm run dev:web` for the web app alone.

Open the web address Vite prints. Vite uses port 4200 and forwards `/api` to port 8000 by default.
Set `CATALOG_API_ORIGIN` to override that address. The demo entries use original phrases synthesized with
[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) and its `af_heart` voice. To seed authorized recordings, pass `--manifest` with a JSON file
in the format of the [demo manifest](../apps/api/demo/catalog.json). Put the audio
files beside the manifest. Existing song IDs are skipped. Add `--replace` to renew their recordings and subtitles. Set `MEDIA_DIRECTORY`
to choose the recording volume. The local default is `tmp/media`.

To run the Vue-only preview, set `VITE_CATALOG_PREVIEW=true` before starting or
building the web app.

### Speech models

Practice uses [TinyASR](https://github.com/dkaraush/tinyasr) in a Web Worker.
The repository includes the WebAssembly runtime. Fetch the pinned TinyASR
weights and Silero voice activity detector into the same directory.

```sh
tinyasr_base='https://huggingface.co/thoratsr7/TinyASR/resolve/7e3e169f9063fa15561e978c0a488ba9bf6d5f92/models'
for file in en-es-it-pt.tzf.gz silero_vad.onnx.gz; do
  curl --fail --location --retry 2 "$tinyasr_base/$file" -o "apps/web/public/tinyasr-model/$file" || break
done
```

Subtitle drafts use the sherpa-onnx browser bundle with the English Zipformer
Small model, about 40 MB. Fetch the pinned
[revision](https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/tree/909bffc2f4de5447907a9fd25161dd1170324f1d)
once from the repository root. Git ignores downloaded model files.

```sh
mkdir -p apps/web/public/spike-model
model_base='https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/resolve/909bffc2f4de5447907a9fd25161dd1170324f1d'
for file in sherpa-onnx-asr.js sherpa-onnx-wasm-main-asr-small.js sherpa-onnx-wasm-main-asr-small.data sherpa-onnx-wasm-main-asr-small.wasm; do
  curl --fail --location --retry 2 "$model_base/$file" -o "apps/web/public/spike-model/$file" || break
done
```

Open `/#/lab` to test TinyASR and the microphone with your own recording and
LRC file.

### Offline lessons

Open a lesson and select **Download for offline**. The service worker saves
the full recording and timed cues on this device. Open **Downloads** while
offline to read the subtitles or remove a saved copy. Select **Shadow and
Repeat** or a subtitle line to practice. Select **Karaoke** to sing the whole
song and see word statistics. Use headphones for Karaoke. Use localhost or trusted HTTPS.
The download includes the speech model, so practice also works offline.

### Local HTTPS

Set `WEB_DEV_HOST` to the DNS name or IP address covered by your development
certificate. Set `WEB_HTTPS_CERT` and `WEB_HTTPS_KEY` to the PEM files. Use
absolute paths or paths relative to the repository root. Keep the files under
an ignored directory such as `tmp/`.

Set `PUBLIC_WEB_ORIGIN` to the matching `https://` URL on port 4200. Source the
updated `.env` in the API and Vite terminals and restart both processes. The API
continues to listen on its local HTTP port behind Vite's HTTPS proxy. Install
the certificate authority on each device that opens the dev site.

### Catalog verification

```sh
createdb -h /tmp -p 55433 audio_practice_test
TEST_DATABASE_URL='postgresql+psycopg:///audio_practice_test?host=/tmp&port=55433' npm exec nx -- test @audio-practice/api
```

Regenerate the browser API types after changing the FastAPI contract.

```sh
mkdir -p tmp
PYTHONPATH=apps/api .venv/bin/python -c 'import json; from audio_practice.main import app; print(json.dumps(app.openapi()))' > tmp/catalog-openapi.json
npm exec --yes --package=openapi-typescript@7.13.0 -- openapi-typescript tmp/catalog-openapi.json -o apps/web/src/shared/api/schema.d.ts
```

## Uploads and worker

Install FFmpeg to make `ffprobe` available. `npm run dev` starts the worker
with the API. To start it separately, run this command from the repository root
with the same `DATABASE_URL` and `MEDIA_DIRECTORY` as the API.

```sh
npm run dev:worker
```

Set the API's `PUBLIC_WEB_ORIGIN` to the exact browser origin and
`GOOGLE_CLIENT_ID` to your Google Web client ID. Set the web build's
`VITE_GOOGLE_CLIENT_ID` to the same ID. Register the web origin in Google
Identity Services. Serve both through the same HTTPS origin for the secure
session cookie. During development Google also supports registered localhost
origins.

Set `DISCOGS_TOKEN` on the worker to look up release metadata. The worker
checks the release tracklist and expires the enrichment after five hours. If no
release matches the album, the worker searches again without it.
Subtitle matching uses permitted prepared catalog entries. The uploader can
provide SRT when there is no clear match.

"This application uses Discogs’ API but is not affiliated with, sponsored or
endorsed by Discogs. ‘Discogs’ is a trademark of Zink Media, LLC."

### Word clips

The worker says the words of published songs with
[Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped).
This is optional. Without the packages or the model, the worker logs what is missing
and songs have no clips. ONNX Runtime needs Python 3.11 to 3.14 in `.venv`.

```sh
.venv/bin/pip install -r apps/api/requirements-voice.txt
.venv/bin/pip install --no-deps --ignore-requires-python misaki==0.9.4
mkdir -p tmp/voice-model
voice_base='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/dd4401a9add81ac692d20e240d22ec9dda82cc29'
curl --fail --location --retry 2 "$voice_base/onnx/model.onnx" -o tmp/voice-model/model.onnx
curl --fail --location --retry 2 "$voice_base/voices/af_heart.bin" -o tmp/voice-model/af_heart.bin
```

The model is 326 MB. The clips are in `words/` in `MEDIA_DIRECTORY`, and all songs
share them. When you change the voice or the sound, also change `RECIPE` in
[word_clips.py](../apps/api/audio_practice/word_clips.py). The worker then makes
new clips for all songs.

A lesson that is already saved gets its clips when the app next opens online.
Reload the app after the worker has made them.

### Timed subtitle providers

LRCLIB is the first external source after the prepared catalog. The worker
searches for synchronized lyrics by title, artist, and album when available,
with no extra configuration. It uses the closest matching recording whose
duration differs by at most 3 seconds. LRCLIB does not grant rights to the lyrics it
returns. [LRCLIB API documentation](https://lrclib.net/docs) and
[terms of use](https://lrclib.net/terms)

### Subtitle drafts

After an upload reaches **Needs subtitles**, select **Generate subtitle draft**
for a recording of up to 20 minutes. The browser retrieves the private recording
and uses Zipformer Small to generate timed text. It saves the draft with the
upload so the owner can edit or download it. Submit the reviewed SRT to
publish the recording. Apply the latest Alembic migration to return pending
drafts from earlier versions to the upload editor.
