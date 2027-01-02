# Deployment

## Production

GitHub Actions deploys after CI passes for a push to `main`. Production
provisioning, database backups and imports, and settings sync are documented in
the `server-config` repository.

## Deploy to a standalone server

You need a server with Docker Compose. Point a DNS name at it. Open ports 80
and 443. Clone the repository on the server and run these commands from its root.

```sh
cp -n deploy/.env.example deploy/.env
```

Set `SITE_HOSTNAME` and `POSTGRES_PASSWORD` in `deploy/.env`. To enable uploads,
also set `GOOGLE_CLIENT_ID` to your Google Web client ID and `PUBLIC_WEB_ORIGIN`
to the exact HTTPS origin. Register that origin in Google Identity Services.
Then build and start the services.

```sh
docker compose -f deploy/compose.yaml up -d --build
```

The build downloads the speech models and the voice model and verifies their
checksums. The worker uses about 750 MB of memory while it makes word clips. Migrations run
before the API and worker start. Caddy gets the HTTPS certificate.

## Error monitoring

[Sentry](https://sentry.io) receives errors, traces, and logs when its settings
are present. Without them, the app sends nothing. See the
[data rules](./FUNCTIONALITY.md#11-privacy-and-monitoring).

Set `SENTRY_WEB_DSN` and `SENTRY_API_DSN` in `deploy/.env`. To see original
source lines in web errors, also set `SENTRY_AUTH_TOKEN` to an organization
token. Then rebuild the services.

Sentry derives a location from the IP address. In each Sentry project, turn on
**Prevent Storing of IP Addresses** and add a data scrubbing rule that removes
`$user.geo.**`.

## Update

Make a backup first. Then get the new code and rebuild.

```sh
git pull --ff-only
docker compose -f deploy/compose.yaml up -d --build
```

## Seed the demo lessons

Run this command once after the first deployment. It skips existing songs.

```sh
docker compose -f deploy/compose.yaml run --rm api python -m audio_practice.seed
```

Add `--replace` to renew the recordings of demo lessons that already exist. Saved
lessons keep the earlier recording until the learner downloads them again.

## Back up

These commands write the database and the media to the current directory. Copy
both files off the server.

```sh
docker compose -f deploy/compose.yaml exec -T db pg_dump -U audio_practice -Fc audio_practice > database.dump
docker compose -f deploy/compose.yaml exec -T api tar -C /data -czf - media > media.tar.gz
```

Do not add `-v` to `docker compose down`. It deletes the data volumes.
