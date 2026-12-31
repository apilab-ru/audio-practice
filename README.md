# Audio Practice

Project for showing speaking practice, based on song with support offline mode.

Stack Vue3 + Python.

## Local setup

Use Node.js 24 and npm.

```sh
npm ci
npm exec nx -- show projects
npm run dev:web
npm exec nx -- build @audio-practice/web
```

- [Implementation plan](./docs/IMPLEMENTATION_PLAN.md)
- [Conversation summary](./docs/DISCUSSION_SUMMARY.md)
- [Repository conventions](./docs/CONVENTIONS.md)
- [Agent instructions](./AGENTS.md)

## Checks and deployment

### Local checks

Run the checks through Nx. See the [check table](./docs/CONVENTIONS.md#local-checks).
CI runs the same checks on each push and pull request.

### Production

GitHub Actions deploys after CI passes for a push to `main`. Production
provisioning, database backups and imports, and settings sync are documented in
the `server-config` repository.

### Deploy to a standalone server

You need a server with Docker Compose. Point a DNS name at it. Open ports 80
and 443. Clone the repository on the server and run these commands from its root.

```sh
cp -n deploy/.env.example deploy/.env
```

Set `SITE_HOSTNAME` and `POSTGRES_PASSWORD` in `deploy/.env`. Leave the sign-in
values empty until Release 2. Then build and start the services.

```sh
docker compose -f deploy/compose.yaml up -d --build
```

The build downloads the speech model and verifies its checksums. Migrations run
before the API and worker start. Caddy gets the HTTPS certificate.

### Error monitoring

[Sentry](https://sentry.io) receives errors, traces, and logs when its settings
are present. Without them, the app sends nothing. See the
[data rules](./docs/implementation/05-release.md#6c-error-monitoring).

Set `SENTRY_WEB_DSN` and `SENTRY_API_DSN` in `deploy/.env`. To see original
source lines in web errors, also set `SENTRY_AUTH_TOKEN` to an organization
token. Then rebuild the services.

Sentry derives a location from the IP address. In each Sentry project, turn on
**Prevent Storing of IP Addresses** and add a data scrubbing rule that removes
`$user.geo.**`.

### Update

Make a backup first. Then get the new code and rebuild.

```sh
git pull --ff-only
docker compose -f deploy/compose.yaml up -d --build
```

### Seed the demo lessons

Run this command once after the first deployment. It skips existing songs.

```sh
docker compose -f deploy/compose.yaml run --rm api python -m audio_practice.seed
```

### Back up

These commands write the database and the media to the current directory. Copy
both files off the server.

```sh
docker compose -f deploy/compose.yaml exec -T db pg_dump -U audio_practice -Fc audio_practice > database.dump
docker compose -f deploy/compose.yaml exec -T api tar -C /data -czf - media > media.tar.gz
```

Do not add `-v` to `docker compose down`. It deletes the data volumes.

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
.venv/bin/alembic -c apps/api/alembic.ini upgrade head
PYTHONPATH=apps/api .venv/bin/python -m audio_practice.seed
```

`npm run db:up` starts PostgreSQL and creates the `audio_practice` database on
first run. It uses a Unix socket on port 55433 and stores data under
`tmp/dev-db`. Run `npm run db:down` to stop it and keep the data for the next
run. If you use your own PostgreSQL instance, set `DATABASE_URL` to that database.

With PostgreSQL running, start the API, web app, and upload worker together from the repository root. Install FFmpeg for the worker.

```sh
npm run dev
```

Use `npm run dev:api` for the API alone or `npm run dev:web` for the web app alone.

Open the web address Vite prints. Vite uses port 4200 and forwards `/api` to port 8000 by default.
Set `CATALOG_API_ORIGIN` to override that address. The demo entries use original phrases synthesized with
[Flite 2.2](https://github.com/festvox/flite/tree/v2.2) and its bundled SLT voice. To seed authorized recordings, pass `--manifest` with a JSON file
in the format of the [demo manifest](apps/api/demo/catalog.json). Put the audio
files beside the manifest. Existing song IDs are skipped. Set `MEDIA_DIRECTORY`
to choose the recording volume. The local default is `tmp/media`.

To run the Vue-only preview, set `VITE_CATALOG_PREVIEW=true` before starting or
building the web app.

### Offline lessons

Open a lesson and select **Download for offline**. The service worker saves
the full recording and timed cues on this device. Open **Downloads** while
offline to read the subtitles or remove a saved copy. Select **Shadow and
Repeat** or a subtitle line to practice. Select **Karaoke** to sing the whole
song and see word statistics. Use headphones for Karaoke. Use localhost or trusted HTTPS.
Practice needs a connection to load the speech model.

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

### Timed subtitle providers

LRCLIB is the first external source after the prepared catalog. The worker
searches for synchronized lyrics by title, artist, and album when available,
with no extra configuration. It uses the closest matching recording whose
duration differs by at most 3 seconds. LRCLIB does not grant rights to the lyrics it
returns. [LRCLIB API documentation](https://lrclib.net/docs) and
[terms of use](https://lrclib.net/terms)

### TinyASR subtitle drafts

TinyASR can generate a private English SRT draft for an upload that is waiting
for subtitles. The uploads page shows the draft in a text area, where the
uploader can correct and submit it. Publication starts after the uploader
submits it.
The worker runs TinyASR offline against the saved audio.

Install the TinyASR CLI in a separate Python environment with Python 3.12 or
later. Download the pinned English model and voice activity detector from
[the TinyASR model repository](https://huggingface.co/thoratsr7/TinyASR/tree/7e3e169f9063fa15561e978c0a488ba9bf6d5f92).

```sh
python3 -m venv tmp/tinyasr/venv
tmp/tinyasr/venv/bin/pip install --only-binary=:all: tinyasr==0.2.0
revision=7e3e169f9063fa15561e978c0a488ba9bf6d5f92
for file in en-es-it-pt.tzf.gz silero_vad.onnx.gz; do
  curl -fLsS "https://huggingface.co/thoratsr7/TinyASR/resolve/$revision/models/$file" -o "tmp/tinyasr/$file" || break
done
```

Set these paths in `.env` for both the API and the worker. Restart both
processes and apply the latest Alembic migration before using draft
generation.

```dotenv
TINYASR_COMMAND=tmp/tinyasr/venv/bin/tinyasr
TINYASR_MODEL=tmp/tinyasr/en-es-it-pt.tzf.gz
TINYASR_VAD=tmp/tinyasr/silero_vad.onnx.gz
```
