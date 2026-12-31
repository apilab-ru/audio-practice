# Shared catalog uploads

## 5A. Upload API and worker

### Purpose

Process a recording and its subtitles before the lesson becomes publicly available.

### Requirements

- Use Google as the v1 sign-in provider. Verify the Google credential on the server and establish an app session.
- Require a signed-in user for uploads. Link the song draft to their user record. Require ownership for private status, metadata correction, subtitle submission, and withdrawal.
- Accept one audio file per upload in v1. Use the same upload and media contracts for future video support.
- Accept MP3, WAV, AAC, M4A, FLAC, and Ogg audio up to 50 MiB. Accept SRT files up to 256 KiB.
- Save the uploaded file to the persistent volume and record its processing status. Read title, artist, album, genre, and duration from the file when available.
- If the title or artist tag is missing, read the missing details from the file name. Treat underscores as spaces. Remove a download site name in brackets from the end. Split the name at dashes with spaces around them. Keep the tags that are present.
- Read the file name as artist, title, and optional album first. If the artist name repeats, use the repetition to find the end of the title. If the order is not clear, also try the title before the artist. Use the first order that a subtitle or Discogs match confirms. If no match confirms an order, show the first reading for correction.
- Require the uploader to confirm permission to share the audio and subtitles publicly and for offline download.
- Enrich online release metadata with authenticated Discogs Database Search. Search by track and artist. Use album when available. Inspect the release tracklist before attaching album, genre, style, or year. Accept a Discogs artist credit with its numeric disambiguation suffix when the base name matches the uploader’s artist. If no release matches the album, search again without it, because file tags often hold an informal album name.
- Search Discogs again after each metadata correction. Drop the release information found for the earlier details. Keep the new release information while the upload waits for subtitles.
- Keep the Discogs release ID and source link when enrichment is available. Follow its freshness and storage terms. Use uploader-supplied metadata in offline lessons.
- Search prepared catalog entries first when matching subtitles. Match title, artist, version, and duration. If multiple usable entries match, prefer entries from the stated album when any exist. Attach a prepared entry automatically only when the selection is unique.
- Read the audio tags, look up release metadata, and look for timed subtitles during the same worker attempt. Keep the same upload ID when the owner corrects the metadata or submits SRT.
- Use LRCLIB as the first external subtitle provider. Search its API by title and artist. Allow a duration difference of up to 3 seconds. Prefer a usable match from the stated album when one exists. Otherwise use the closest usable match by duration. No approval list is required. Accept synchronized lyrics only when the returned recording metadata matches. Keep the SRT fallback available when LRCLIB cannot supply an eligible match.
- If there is no clear match, accept corrected title and artist and optional album or version. Retry matching against the existing recording. If matching still fails, accept an SRT file.
- Let the owner request a private TinyASR draft from the saved upload when matching fails. Run the configured English model locally on recordings up to 20 minutes. Reuse the upload job and keep the recording private until the owner submits reviewed SRT.
- If TinyASR finds no usable words in the original mix, retry on a temporary voice-focused copy. Preserve the original audio and time offsets. Let the uploader review incomplete drafts.
- Validate SRT syntax, cue order, and cue time bounds against the audio duration. Return cue numbers for validation errors when available.
- Publish only when the recording, eligible subtitles, and sharing confirmation are in place. Keep pending and failed uploads out of public routes. Let the owner cancel a pending upload or withdraw a published song. Let the owner permanently delete a withdrawn upload with its subtitles and audio file.

### Verification

- Verify that an untagged file publishes when its file name gives the matching title and artist in either order. Verify that an unconfirmed reading waits for correction.
- Test a clear match, ambiguous metadata, successful matching after correction, and a valid SRT fallback.
- Verify that an LRCLIB match publishes in the same worker attempt. Verify that a mismatched recording, invalid cue times, and an unavailable LRCLIB leave the upload private.
- Verify that an incorrect album still allows an eligible subtitle match. Verify that the correct album breaks a tie between usable matches.
- Test malformed and out-of-bounds SRT and check the returned cue numbers.
- Test worker recovery after an interrupted claim. Verify that retries yield one publication and that a withdrawn upload cannot be published by a stale job.
- Verify that a valid Google credential starts a session, an invalid credential is rejected, and a signed-out request cannot create an upload. Verify that signing out ends the app session.
- Verify that a second user cannot read or modify the first user's upload. Verify that the first user can withdraw it after publication.
- Cancel a pending upload and verify that it stays out of the public catalog.
- Verify that only the owner can delete an upload, only after withdrawal, and that its audio file is removed.
- Check search, song detail, and media routes before publication, after publication, and after withdrawal.

## 5B. Upload screens and catalog publication

### Purpose

Let an uploader follow processing and fix recoverable problems with the same recording.

### Requirements

- Let the uploader sign in with Google before submitting a recording. Collect the recording and the sharing confirmation. Select the confirmation by default. Do not accept the upload if the uploader clears it. Show processing and failure states.
- Show when a recording is waiting in the queue and when the worker is processing it. Refresh the status while either state is active.
- Ask for the title, artist, and optional album when the uploader checks the song details.
- When asking for song details, show cover art to the owner. Use the art embedded in the file, then Cover Art Archive by artist and album. If the album is empty or has no cover, search the archive by the title of the Discogs release, then by the title of the song, because a single usually has the same title. If the archive is unavailable, try again the next time the cover is requested. Show a placeholder when no source has a cover. Show published songs with cover art from the same sources. Save a found image with the media, hide it after withdrawal, and remove it on deletion.
- List the owner's recordings with the same row as the catalog: cover, title, artist, and duration when known. Highlight the selected recording.
- Save the lesson on the uploader's device as soon as it is published, so that practice needs no separate download. If the uploader left the upload screen, save it when they next open the uploads or the song. Offer the download button if the save fails. Do not save the lesson again after the uploader removes the download.
- Restore the current upload after a reload on the same device. Let uploaders return to an earlier upload from their upload list.
- Show the artist next to the title of the current recording.
- Prompt for metadata correction when requested by the API. Offer SRT if matching still fails. Let the uploader edit the song details again at that step, and repeat the Discogs and subtitle searches after saving. Show SRT errors and allow another submission.
- When TinyASR is configured, offer draft generation. When the draft is ready, show its SRT in an editable text area with a submit button, and keep the download available. Keep the edited text after a validation error. Show draft errors and keep manual SRT upload available.
- Show linked Discogs attribution where enriched metadata is displayed.
- Give the uploader a cancel action while the upload is pending. Show the catalog entry and a withdrawal action after publication. For a withdrawn upload, offer permanent deletion with a confirmation and remove it from the upload list.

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
- Correct a wrong album while the upload waits for subtitles. Verify that the searches run again and that the release information appears.
- Upload a recording and verify that its song page is ready to practice without a download. Leave the upload screen during processing and verify the same.
- Verify that a published entry can be opened from search and that withdrawing it removes public access.
- Verify that the owner can generate a draft without publishing, edit it in the text area, and submit it. Verify that a validation error keeps the edits.

## 5C. Upload readiness

### Purpose

Make uploads safe to open on the public deployment.

### Requirements

- Apply the project owner's decisions on subtitle rights and who can upload.
- Limit the number of stored uploads for each user. Reject uploads when the media volume is nearly full.
- Let the project owner withdraw any published song.
- End a phrase before a long instrumental break when its LRC line has no end time.
- Let the uploader correct a constant subtitle offset. An LRCLIB match can differ from the recording by up to 3 seconds.

### Verification

- Verify that a user who is not permitted to upload is rejected and that a user over the limit sees the reason.
- Verify that the project owner can withdraw another user's song.
- Upload a recording with a shifted subtitle match, correct the offset, and verify that the phrases line up in Shadow and Repeat.
