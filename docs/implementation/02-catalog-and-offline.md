# Catalog and offline downloads

## 2A. Catalog API and media

### Purpose

Serve prepared lessons through the same public contract that published uploads will use.

### Requirements

- Seed a few prepared songs with stable IDs, metadata, one audio file per song, and timed cues.
- Search titles and artists. Filter by album and by stable genre key. Show the genre label.
- Include a cover URL in the online song summary when available.
- Give a prepared song a cover URL only when its manifest gives one. Give each uploaded song a cover URL and search for the art when it is requested.
- Do not request art for a song without a cover URL, online or in a saved lesson. Show the placeholder at once.
- Capitalize the first letter of titles and artists in downloaded lessons, including ones saved earlier.
- Show downloaded lessons with the same row as the catalog: cover, title, artist, and duration. Mark incomplete downloads. Save the cover when available and show a placeholder otherwise.
- Return song metadata, the media descriptor, and ordered cues from the song detail route.
- Serve the complete audio file from the media route in a single response.
- Expose only published songs through catalog, detail, and media routes. Keep those routes public.
- Generate browser API types from the FastAPI OpenAPI schema.
- Use original spoken demo recordings for local setup. Seed owner-prepared songs only when their distribution is permitted.
- Load search results and song details from the API by default. Keep filters in the URL. Show an error and a retry action when the catalog cannot be loaded.
- Give published lessons an in-app download action for offline use.

### Frontend preview

- Use the supplied mobile mockups and SVG icons for the catalog and song detail.
- Provide searchable sample metadata when the developer explicitly enables preview mode. Filter by genre and album. Preserve the filters when returning from song detail.
- Reserve the Downloads and Uploads navigation items for their implementation steps. Show their unavailable state in the preview.

### Verification

- Test title and artist search and album and genre filters with seeded catalog records.
- Change a genre label and verify that its filter key still finds the same songs.
- Fetch song details and verify that the cues correspond to the linked recording.
- Fetch the media URL and verify the response status, content type, and complete file.
- In the frontend preview, filter the catalog, open a result, and return with the same filters.

## 2B. Offline downloads

### Purpose

Make a downloaded lesson available after the browser restarts without a network connection.

### Requirements

- Start caching the app shell, practice modes, and shared speech recognition assets when the application opens online.
- Use the service worker to download the complete song file and store it with song metadata and cues in Cache Storage. Expose the lesson in Downloads after its files are stored.
- Open saved lessons from Downloads when the API is unreachable. Show the saved cues in a collapsible subtitle list. Play the recording in Shadow and Repeat. Do not show a separate audio player.
- Create a local Blob URL from the stored file for playback and seeking. Release the URL when the player no longer uses it.
- Reuse a model version across lessons. Keep shared model assets available while a completed download references them.
- Complete a new download and show **Ready offline** after the app shell, speech recognition assets, lesson metadata, cues, and recording are stored. Report interruption and allow retry.
- Allow removal. Reconcile the download state against persisted files after reload or browser storage clearing.
- Save practice progress separately from download state.

### Verification

- Download a lesson without opening any practice mode. Close the browser, enable airplane mode, and reopen the installed PWA on both target phones. Open Shadow and Repeat and Karaoke and confirm that speech recognition is ready.
- Open the lesson, select a subtitle line, and verify that its phrase is ready to play in Shadow and Repeat.
- Interrupt a download and retry it. Simulate a missing media file and verify that the app stops showing **Ready offline**.
- Download two lessons, remove one, and verify that the other still opens offline. Repeat with a shared model once an offline practice mode uses it.
