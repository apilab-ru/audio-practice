# 6. Verification and deployment

## Purpose

Deploy a working portfolio demo and verify its supported online and offline flows.

## Requirements

- Run Nx checks for the Vue app and pytest for the API and worker. Use a dedicated PostgreSQL database for migration and integration tests.
- Use a predictable transcript in Playwright to verify the practice flows. Keep microphone and airplane-mode phone checks separate.
- Deploy the frontend, API, worker, PostgreSQL, and persistent media using Docker Compose behind HTTPS.
- Add the live demo, local setup, and an airplane-mode walkthrough to the README.

## Verification

- Run lint, unit tests, the production build, and browser tests in CI.
- Apply Alembic migrations to a clean test database. Run catalog, upload, worker, and publication regression checks.
- On the HTTPS deployment, verify catalog search, full-file download, offline seeking and practice, Google sign-in, and upload publication and withdrawal. Verify that PostgreSQL and stored media survive a service restart.
- Record the physical iPhone and Android results for the practice modes included in the release.
