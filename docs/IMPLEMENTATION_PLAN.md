# Audio Practice implementation plan

## Goal

Ship a mobile-friendly Vue app that lets learners download a song, practice speaking along with it, and see which words the app recognized. Build and deploy the Vue frontend, Python API, and database as a full-stack portfolio project.

## Stack

| Area                      | Choice                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                       | Vue 3, TypeScript, Vite, Vue Router, and a service worker                                                                                                         |
| API                       | Python, FastAPI, Pydantic, OpenAPI-generated browser types, and Google sign-in for uploaders                                                                      |
| Data and processing       | PostgreSQL, SQLAlchemy, Alembic, and a separate worker that claims upload jobs                                                                                    |
| Media and offline storage | Persistent server volume for song files, service worker caches for completed downloads, the app shell and recognition assets, and IndexedDB for practice progress |
| Speech                    | Benchmark sherpa-onnx WebAssembly with an English model in a Web Worker                                                                                           |
| Delivery                  | Nx targets, Vitest, Playwright, pytest, CI, and Docker Compose behind HTTPS on the VPS                                                                            |

## Build order

The repository starts with the Vue workspace. The backend, storage schema, and feature contracts in this plan are proposed implementation targets. Each step's linked document describes the requirements and verification.

| Step | Module                                                                                                           | Depends on                                                     | Complete when                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1    | [Phone audio and speech spike](implementation/01-audio-spike.md)                                                 | Existing web scaffold and a permitted sample                   | The iPhone and Android results support a release decision for each practice mode                     |
| 2A   | [Catalog API and media](implementation/02-catalog-and-offline.md#2a-catalog-api-and-media)                       | Shared catalog contract                                        | Seeded songs can be found, opened, and downloaded through the API                                    |
| 2B   | [Offline downloads](implementation/02-catalog-and-offline.md#2b-offline-downloads)                               | 2A for playback. Step 1 model selection for recognition assets | The installed PWA opens, seeks, and recovers a downloaded lesson in airplane mode                    |
| 3    | [Shadow and Repeat](implementation/03-practice.md#3-shadow-and-repeat)                                           | Step 1 and 2B                                                  | One complete cue can be played, repeated, scored, retried, and resumed offline                       |
| 4    | [Karaoke](implementation/03-practice.md#4-karaoke)                                                               | Step 3 and the karaoke decision from step 1                    | A session produces per-cue results on phones with the app open                                       |
| 5A   | [Sign-in, upload API, and worker](implementation/04-uploads.md#5a-upload-api-and-worker)                         | 2A and shared publication rules                                | Signed-in users can submit audio and the worker can process it through matching or subtitle fallback |
| 5B   | [Upload screens and catalog publication](implementation/04-uploads.md#5b-upload-screens-and-catalog-publication) | 5A                                                             | A user can publish a playable upload, recover from a subtitle error, and withdraw the upload         |
| 6    | [Verification and deployment](implementation/05-release.md)                                                      | 2B, 3, 5B, and the step 4 release decision                     | CI passes and the HTTPS demo supports the release flows                                              |

Settle shared payloads before splitting API and browser implementation. Step 2A can start during the phone spike. Steps 3 and 5A can proceed in parallel once their dependencies are ready. If phone results make karaoke scoring unreliable, prioritize releasing Shadow and Repeat and keep the karaoke limitation visible.

## Implementation references

- [Main interfaces and storage](implementation/CONTRACTS.md)
- [Skills, agent roles, and model selection](implementation/WORKFLOW.md)
- [Repository conventions and local checks](CONVENTIONS.md)

## Technical references

- [Discogs Database Search](https://www.discogs.com/developers/#page:database,header:database-search)
- [Discogs API terms](https://support.discogs.com/hc/en-us/articles/360009334593-API-Terms-of-Use)
- [sherpa-onnx WebAssembly demos](https://k2-fsa.github.io/sherpa/onnx/wasm/hf-spaces.html)
- [Google ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
