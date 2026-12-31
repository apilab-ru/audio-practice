# Repository conventions

The [implementation plan](IMPLEMENTATION_PLAN.md) owns release scope and build
order. [AGENTS.md](../AGENTS.md) owns code and review rules.

## Workspace boundaries

- `apps/web` holds the Vue application. Group code by feature, then by
  responsibility, for example `src/catalog/components/song-card/SongCard.vue`.
  Use `composables/` for reusable Vue state and `useSomething` for composable names.
- The planned FastAPI app owns request validation with Pydantic, PostgreSQL
  access, and upload processing. Keep credentials, database access, and server
  dependencies out of browser bundles.
- Use the API's OpenAPI schema as the source for browser API types. Keep generated
  types separate from handwritten code.
- Keep browser persistence, speech recognition, and HTTP calls outside Vue
  presentation components. Treat server catalog data and device progress as
  separate sources of truth. Show a download as ready after persistence succeeds.
- Keep local secrets in ignored environment files. Use synthetic values in
  checked-in examples and a separate database for integration tests.

## Specifications

Keep product requirements and verification in the relevant feature document
as the app grows. Use short, active sentences and one instruction per sentence,
following the ASD-STE100 style used in Filecab. Use **Purpose**, **Requirements**,
and **Verification** headings in feature specs. Record assumptions as open until
verified. Keep investigation notes in the conversation summary and resulting
requirements in the implementation plan or feature specs.

## Formatting

Use two spaces for web files, single quotes, semicolons, trailing commas, LF
line endings, and a Prettier print width of 100. Use four spaces for Python.
Exclude generated files, build output, caches, lockfiles, and local environment
files from formatting.

In Vue templates, Prettier uses `htmlWhitespaceSensitivity: "ignore"` to
wrap mixed text and tags without breaking the brackets away from their tags.
Keep label text and its input on separate lines. Prettier owns Vue formatting.

## Local checks

| Check                     | Command                                                                           |
| ------------------------- | --------------------------------------------------------------------------------- |
| Format the workspace      | `npm run format`                                                                  |
| Lint                      | `npm run lint`                                                                    |
| Lint with automatic fixes | `npm run lint:fix`                                                                |
| Type check                | `npm exec nx -- run-many -t typecheck`                                            |
| Web unit tests            | `npm exec nx -- test @audio-practice/web`                                         |
| API and database tests    | `npm exec nx -- test @audio-practice/api` with `TEST_DATABASE_URL` set            |
| Production build          | `npm exec nx -- build @audio-practice/web`                                        |
| Chromium browser tests    | `npm exec nx -- e2e @audio-practice/web-e2e` after `npx playwright install chromium` |

Create `.venv` and install `apps/api/requirements-dev.txt` before the API tests.
Install FFmpeg. Set `TEST_DATABASE_URL` to a dedicated PostgreSQL database.
Without it, the database tests are skipped. CI fails on a skipped test.
Keep real-device microphone and airplane-mode checks separate from simulated
browser tests.
