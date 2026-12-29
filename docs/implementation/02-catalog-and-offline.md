# Catalog and offline downloads

## 2A. Catalog API and media

### Purpose

Serve prepared lessons through the same public contract that published uploads will use.

### Requirements

- Seed a few prepared songs with stable IDs, metadata, one audio file per song, and timed cues.
- Search titles and artists. Filter by album and by stable genre key. Show the genre label.
- Include a cover URL in the online song summary when available.
- Return song metadata, the media descriptor, and ordered cues from the song detail route.
- Serve the complete audio file from the media route in a single response.
- Expose only published songs through catalog, detail, and media routes. Keep those routes public.
- Generate browser API types from the FastAPI OpenAPI schema.

### Frontend preview

- Use the supplied mobile mockups and SVG icons for the catalog and song detail.
- Provide searchable sample metadata until the catalog API is available. Filter by genre and album. Preserve the filters when returning from song detail.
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

- Cache the app shell and required recognition assets while online.
- Download the complete song file and store it with the offline song metadata and cues in IndexedDB.
- Create a local Blob URL from the stored file for playback and seeking. Release the URL when the player no longer uses it.
- Reuse a model version across lessons. Keep shared model assets available while a completed download references them.
- Show **Ready offline** only after all required assets and download metadata are stored. Report interruption and allow retry.
- Allow removal. Reconcile the download state against persisted files after reload or browser storage clearing.
- Save practice progress separately from download state.

### Verification

- Download a lesson, close the browser, enable airplane mode, and reopen the installed PWA on both target phones.
- Open the lesson, seek within its audio, and resume progress once Shadow and Repeat is available.
- Interrupt a download and retry it. Simulate a missing media file or model asset and verify that the app stops showing **Ready offline**.
- Download two lessons that use the same model, remove one, and verify that the other still opens offline.
