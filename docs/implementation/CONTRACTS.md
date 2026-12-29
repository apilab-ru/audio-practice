# Main interfaces and storage

These are proposed v1 contracts. FastAPI owns HTTP validation and the OpenAPI schema. Vue consumes generated HTTP types and keeps browser-only practice models separate. Use opaque string IDs, integer milliseconds for audio offsets, and UTC ISO 8601 strings for timestamps exchanged over HTTP.

## HTTP interfaces

| Interface | Input | Output or effect |
| --- | --- | --- |
| `GET /songs` | Optional `q` for title or artist, `album`, and `genre` (a genre key) | Published song summaries with ID, title, artist, album, genres, duration, and optional cover URL. Include eligible Discogs enrichment and attribution when available |
| `GET /songs/{songId}` | Published song ID | Song metadata, one media descriptor, and ordered cues. Return eligible online enrichment separately from the seed or uploader metadata |
| `GET /songs/{songId}/media/` | Published song ID | Return the complete file with its content type and `200 OK`. Return `404` when the song or file is unavailable |
| `POST /uploads` | Signed-in user, multipart `file` and sharing confirmation | Private upload ID and status. Accept audio in v1. Persist the file, create a private song draft, link it to the uploader, and enqueue processing before returning success |
| `GET /uploads/{uploadId}` | Uploader authorization | Status, editable metadata, errors where applicable, and the song ID after publication |
| `PATCH /uploads/{uploadId}/metadata` | Title, artist, optional album and version label | Save corrections and enqueue subtitle matching for the same upload |
| `PUT /uploads/{uploadId}/subtitles` | SRT file | Return validation errors with cue numbers where available, or queue publication |
| `DELETE /uploads/{uploadId}` | Uploader authorization | Cancel a pending upload or withdraw a published song. Prevent further publication or public access through the server |
| `POST /auth/google` | Google Identity Services credential | Verify the credential, resolve or create the user, and establish an app session |
| `GET /auth/me` | App session | Return the current user, or `401` if signed out |
| `POST /auth/logout` | App session | End the app session and clear its cookie |

Verify Google credentials server-side and find the user by the verified `sub` claim. Use a secure `HttpOnly` cookie for the app session. Apply CSRF protection to sign-in and authenticated mutations. Resolve the signed-in user to `users.id` server-side. Check ownership through `jobs.song_id` and `user_uploaded` before returning private status or changing an upload. Keep catalog browsing and local practice available without signing in. A copy already stored on a user's device may remain available after withdrawal.

An upload starts in `queued` and moves to `processing` when a worker claims it. A clear subtitle match can proceed to `published`. A first ambiguous or missing match leads to `needs_metadata`. A failed match after correction leads to `needs_subtitles`. An accepted correction or valid SRT queues processing again. Invalid SRT leaves the upload in `needs_subtitles`. An exhausted processing retry ends in `failed`. Withdrawal takes precedence over any pending job.

## Shared and browser interfaces

| Model | Main fields or operations | Used by |
| --- | --- | --- |
| `SongDetail` | `songId`, title, artist, album, genres, `durationMs`, `media`, and ordered cues | API, downloader, both practice modes |
| `SongMedia` | `kind`, `contentType`, and `url`. V1 returns `kind: "audio"`. The same descriptor can describe a video when video support is added | API and downloader |
| `Genre` | Stable `key` for filtering and `label` for display | Catalog API and offline lessons |
| `SubtitleCue` | `id`, `startMs`, `endMs`, `text`. Cue offsets refer to the linked recording | API, downloader, both practice modes |
| `SpeechRecognizer` | Load the selected runtime and model, accept microphone audio, emit transcript segments with timestamps relative to capture start, stop or cancel a session | Speech Web Worker, both practice modes |
| `PracticeAttempt` | Local ID, song ID, cue ID, mode, transcript, word results, attempt time | Practice modes and progress storage |
| `OfflineDownload` | Song ID, local song metadata and cues, complete media Blob, and required speech model version for a completed download | Downloader, player, and offline status UI |
| `UploadStatus` | `queued`, `processing`, `needs_metadata`, `needs_subtitles`, `published`, `failed`, or `withdrawn` | API, worker and upload UI |

Store each completed download's song data and media together in IndexedDB, keyed by song ID. Play the stored media through a local Blob URL. Store practice progress and attempts separately, keyed by song and cue. Keep cue IDs stable when downloading the same lesson again. Store the app shell and model assets in the service worker cache. Map the recognizer's timestamps to the playback position in the Karaoke session.

## PostgreSQL tables

| Table | Main columns | Relationships and rules |
| --- | --- | --- |
| `genres` | `id`, `key`, `label` | Unique, stable key used for filtering. Edit the label independently of the key |
| `songs` | `id`, `genres_keys` (`text[]`, default empty), `title`, `artist`, `album`, `published_at`, nullable `cover_url`, `duration_ms`, `version_label`, `media_key`, `media_kind`, `media_content_type`, `withdrawn_at`, `sharing_confirmed_at`, optional `release_metadata` (`jsonb`) | One row per song, including private upload drafts. Each song has one media file. The optional version label helps match subtitles to the recording. Public reads require a publication timestamp and an empty withdrawal timestamp. Require playable media, valid subtitles, and sharing permission before publication |
| `subtitles` | `id`, `song_id`, `text` (`jsonb`) | Unique foreign key to `songs`. Store the full ordered array of cue objects, each with `id`, `startMs`, `endMs`, and `text`. Validate cue IDs, order, and `0 <= startMs < endMs <= durationMs` before writing |
| `users` | `id`, `google_sub`, `created_at` | One row per user. Keep `google_sub` unique. Use the app user ID for upload ownership |
| `user_uploaded` | `song_id`, `user_id`, `uploaded_at` | Use `song_id` as the primary key and as a foreign key to `songs`. Use `user_id` as a foreign key to `users`. A user can upload multiple songs. Each uploaded song has one owner. Seeded songs have no ownership row |
| `jobs` | `id`, `kind`, `status`, `attempt_count`, `available_at`, `lease_expires_at`, `last_error`, `song_id`, `claim_token` | Foreign key to `songs`. Keep one upload processing job per song. Use its ID as the private upload ID across corrections and retries |

Step 2A creates `genres`, `songs`, and `subtitles`. Step 5A adds `users`, `user_uploaded`, `jobs`, and upload-specific song fields. Media files live on the persistent volume. Build the public media URL from the song ID.

Validate and deduplicate genre keys against `genres` on catalog writes. Keep keys stable because the array provides no foreign key per element. Use an array containment filter on `genres_keys` and a GIN index for genre searches. Search catalog summaries through `songs` and load the subtitle JSON for song details or subtitle matching. Index `user_uploaded.user_id` to look up a user's songs. Index queued jobs by `available_at` and `id` for claim order.

Store eligible Discogs release ID, source URL, fetch and expiry timestamps, and permitted enriched fields in `release_metadata`. Use that document for online display subject to the provider's freshness and storage terms. Use seed or uploader metadata in offline lessons. Treat the optional cover URL as online catalog metadata.

Create the song draft, uploader link, and first job in one transaction. Write draft changes and queue the next processing attempt in one transaction. Save validated SRT in `subtitles` in the same transaction that queues publication. Claim jobs atomically and recover expired leases. Check the active claim and withdrawal status before committing worker results. Publish the song, its validated subtitles, and the job status in one transaction. Cancel or withdraw the song and mark its job withdrawn in one transaction.
