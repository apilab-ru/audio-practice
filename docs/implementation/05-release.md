# 6. Verification and deployment

## 6A. Early deployment

### Purpose

Give both phones a trusted HTTPS address before practice work depends on them.

### Requirements

- Deploy the frontend, API, worker, PostgreSQL, and persistent media using Docker Compose behind HTTPS.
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

## 6C. Error monitoring

### Purpose

Show the project owner which errors and slow requests happen in production.

### Requirements

- Send web errors to one Sentry project. Send API and worker errors to a second project.
- Send errors, traces, and logs. Sample 10% of traces in production and all traces in other environments.
- Link a browser request and its API request in one trace. Do not send trace headers to other services.
- Send the song ID with an error when it is known. Do not send other user data: IP address, account, browser version, cookies, headers, request content, search text, or upload IDs.
- Set both Sentry projects to discard the IP address and the location that Sentry derives from it.
- Record the browser session only when an error occurs. Mask all text and input, and block all media. Do not record while the address contains search text.
- Upload source maps during the production build when a Sentry token is set. Do not publish them on the site.
- Send nothing when no Sentry address (DSN) is set. Keep it empty for local work, tests, and CI.

### Verification

- Test that private values are removed before sending and that the song ID stays.
- Send a test error from the web app, the API, and the worker. Find each one in Sentry.
- Find one trace that contains the browser request and the API request.
- Check that a web error shows the original source line and that the site serves no source maps.
