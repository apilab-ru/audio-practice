# 6. Verification and deployment

## 6A. Early deployment

### Purpose

Give both phones a trusted HTTPS address before practice work depends on them.

### Requirements

- Deploy the frontend, API, worker, PostgreSQL, and persistent media using Docker Compose behind HTTPS.
- On `107.173.165.46`, use the host Nginx for `record.apilab.ru` and the host PostgreSQL 17 for the `audio_practice` database. Serve the API under `/api/` on the same origin.
- Deploy a checked source archive over a restricted SSH account. Keep production settings and media on the VPS between releases.
- Deploy to production from `main` only.
- Use `server-config` to back up and import the PostgreSQL database and to merge explicitly named environment settings.
- Apply Alembic migrations before the API and worker start.
- Fetch the pinned speech model during the build and verify its checksum.
- Leave Google sign-in unconfigured until Release 2.

### Verification

- Verify catalog search, full-file download, and opening practice from a subtitle line offline on the deployment.
- Verify that PostgreSQL and stored media survive a service restart.
- Open the speech lab on both phones and grant microphone access.

## 6B. Release checks

### Purpose

Deploy a working portfolio demo and verify its supported online and offline flows.

### Requirements

- Run Nx checks for the Vue app and pytest for the API and worker. Use a dedicated PostgreSQL database for migration and integration tests.
- Use a predictable transcript in Playwright to verify the practice flows. Keep microphone and airplane-mode phone checks separate.
- Add the live demo, local setup, and an airplane-mode walkthrough to the README.

### Verification

- Run lint, unit tests, the production build, and browser tests in CI.
- Apply Alembic migrations to a clean test database. Run catalog, upload, worker, and publication regression checks.
- For Release 1, verify catalog search, full-file download, opening practice from a subtitle line, and offline practice on the HTTPS deployment.
- For Release 2, also verify Google sign-in and upload publication and withdrawal.
- Record the physical iPhone and Android results for the practice modes included in the release.
