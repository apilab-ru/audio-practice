# Shared catalog uploads

## 5A. Upload API and worker

### Purpose

Process a recording and its subtitles before the lesson becomes publicly available.

### Requirements

- Use Google as the v1 sign-in provider. Verify the Google credential on the server and establish an app session.
- Require a signed-in user for uploads. Link the song draft to their user record. Require ownership for private status, metadata correction, subtitle submission, and withdrawal.
- Accept one audio file per upload in v1. Use the same upload and media contracts for future video support.
- Save the uploaded file to the persistent volume and record its processing status. Read title, artist, album, genre, and duration from the file when available.
- Require the uploader to confirm permission to share the audio and subtitles publicly and for offline download.
- Enrich online release metadata with authenticated Discogs Database Search. Search by track and artist. Use album when available. Inspect the release tracklist before attaching album, genre, style, or year.
- Keep the Discogs release ID and source link when enrichment is available. Follow its freshness and storage terms. Use uploader-supplied metadata in offline lessons.
- Search prepared catalog entries first when matching subtitles. Match title and artist, then album or version and duration. Use eligible external subtitle sources only when the intended sharing and offline use are permitted. Attach a clear match automatically.
- If there is no clear match, accept corrected title and artist and optional album or version. Retry matching against the existing recording. If matching still fails, accept an SRT file.
- Validate SRT syntax, cue order, and cue time bounds against the audio duration. Return cue numbers for validation errors when available.
- Publish only when the recording, eligible subtitles, and sharing confirmation are in place. Keep pending and failed uploads out of public routes. Let the owner cancel a pending upload or withdraw a published song.

### Verification

- Test a clear match, ambiguous metadata, successful matching after correction, and a valid SRT fallback.
- Test malformed and out-of-bounds SRT and check the returned cue numbers.
- Test worker recovery after an interrupted claim. Verify that retries yield one publication and that a withdrawn upload cannot be published by a stale job.
- Verify that a valid Google credential starts a session, an invalid credential is rejected, and a signed-out request cannot create an upload. Verify that signing out ends the app session.
- Verify that a second user cannot read or modify the first user's upload. Verify that the first user can withdraw it after publication.
- Cancel a pending upload and verify that it stays out of the public catalog.
- Check search, song detail, and media routes before publication, after publication, and after withdrawal.

## 5B. Upload screens and catalog publication

### Purpose

Let an uploader follow processing and fix recoverable problems with the same recording.

### Requirements

- Let the uploader sign in with Google before submitting a recording. Collect the recording and the sharing confirmation. Show processing and failure states.
- Prompt for metadata correction when requested by the API. Offer SRT if matching still fails. Show SRT errors and allow another submission.
- Show linked Discogs attribution where enriched metadata is displayed.
- Give the uploader a cancel action while the upload is pending. Show the catalog entry and a withdrawal action after publication.

Suggested SRT upload copy

> We couldn’t find timed subtitles for this recording. Upload an `.srt` file timed to your audio. Use one phrase per cue and include when it starts and ends.

```srt
1
00:00:12,500 --> 00:00:15,200
I’ll meet you by the station.
```

The v1 upload flow has no timing preview and no separate local lyrics import.

### Verification

- Upload a recording, correct its metadata, submit an invalid SRT, and recover with a valid SRT without uploading the audio again.
- Verify that a published entry can be opened from search and that withdrawing it removes public access.
