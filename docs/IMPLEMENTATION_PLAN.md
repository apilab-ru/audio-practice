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
| Delivery                  | Nx targets, Vitest, Playwright, pytest, CI, Sentry, and Docker Compose behind HTTPS on the VPS                                                                    |

## Current state

Reviewed on 2026-12-30.

- The [catalog and offline playback](implementation/02-catalog-and-offline.md) are implemented. The [upload API, worker, and upload screens](implementation/04-uploads.md) are implemented.
- The speech lab recognizes phrases on desktop. The project owner reports that it works on an Android phone. The iPhone is untested.
- Shadow and Repeat slices 3A through 3D are implemented. The app prepares the shared speech model and the practice modes in the background. Real-device microphone and airplane-mode checks remain open.
- [Karaoke](implementation/03-practice.md#4-karaoke) is implemented ahead of its release. It is untested on phones, with real singing, and for playback leakage.
- The CI workflow and Docker Compose files are written. Neither has run yet.

## Build order

Deliver Shadow and Repeat before adding more upload features. Deploy early because phone microphone, PWA, and sign-in checks need trusted HTTPS. Ship in three releases. The section numbers in the linked specs are names. The list below sets the order.

### Release 1: practice a prepared lesson offline

1. **Baseline.** Commit the current work in reviewable parts. Add an Nx target for pytest. Run lint, unit tests, API tests, the production build, and browser tests in CI. Complete when CI passes on a clean checkout.
2. **[Early deployment](implementation/05-release.md#6a-early-deployment).** Depends on 1. Complete when both phones open the catalog and the speech lab over HTTPS.
3. **[Phone gate](implementation/01-audio-spike.md#phone-gate).** Depends on 2. Complete when the iPhone and Android results approve or reject the pinned model for Shadow and Repeat.
4. **[Shadow and Repeat](implementation/03-practice.md#3-shadow-and-repeat).** Slices 3A and 3B depend on 1 and can run alongside 2 and 3. Slice 3C depends on the phone gate. Slice 3D follows 3A. Complete when a downloaded lesson can be practiced, scored, and resumed in airplane mode.
5. **[Release checks](implementation/05-release.md#6b-release-checks).** Depends on 2 and 4. Complete when the deployed demo passes the Release 1 checks.

### Release 2: open uploads to other people

6. **[Upload readiness](implementation/04-uploads.md#5c-upload-readiness).** Depends on Release 1. Keep sign-in unconfigured on the public deployment until this step is complete. Limit upload changes to bug fixes until then.

### Release 3: Karaoke

7. **[Karaoke](implementation/03-practice.md#4-karaoke).** Depends on Shadow and Repeat and the playback leakage results. Hide the mode if the results are unreliable with headphones.

## Open decisions

- **Subtitle rights.** LRCLIB does not grant rights to its lyrics, and a match publishes without review by the uploader. Decide whether a match publishes automatically or waits for the uploader's confirmation. Decide before Release 2.
- **Who can upload.** Any Google account can publish to the public catalog. Decide between an allowlist and open sign-up with limits. Decide before Release 2.
- **Release 1 lessons.** The three demo lessons have two phrases each. Choose at least one longer lesson with permitted audio and subtitles.
- **Fallback model.** Choose a smaller model to test if the pinned model fails on the iPhone.

## Loading states

- Use content-shaped skeletons while screens, covers, and practice resources load. Keep loading announcements accessible and preserve progress messages for user actions.
- Use consistent spacing between song rows in Catalog, Downloads, and Uploads.

## Implementation references

- [Main interfaces and storage](implementation/CONTRACTS.md)
- [Skills, agent roles, and model selection](implementation/WORKFLOW.md)
- [Repository conventions and local checks](CONVENTIONS.md)

## Technical references

- [Discogs Database Search](https://www.discogs.com/developers/#page:database,header:database-search)
- [Discogs API terms](https://support.discogs.com/hc/en-us/articles/360009334593-API-Terms-of-Use)
- [sherpa-onnx WebAssembly demos](https://k2-fsa.github.io/sherpa/onnx/wasm/hf-spaces.html)
- [Google ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
