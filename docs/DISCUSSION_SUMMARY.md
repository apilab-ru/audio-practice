# Conversation summary

The existing Angular `audio-record` app reads English song lines and Russian translations aloud, then checks a speech transcript against each line. The new project is a standalone Nx workspace for learning Vue and Python and building a full-stack portfolio demo.

## Decisions

- Use Vue 3 and TypeScript with FastAPI and PostgreSQL. The public catalog starts with a few songs prepared by the project owner.
- **Shadow and Repeat** plays a real song phrase with subtitles, stops playback while the learner repeats, and records progress with word-level feedback.
- **Karaoke** plays the song and subtitles while the learner speaks or sings along, then shows errors by line.
- People search the server catalog by title while online and download the recording and timed subtitles. Both practice modes and progress should work offline once the required files and speech model are present.
- Each song has one downloadable media file. Song details include its URL and timed subtitles. The client downloads the whole file and seeks in the local copy. V1 accepts audio. The same media descriptor can support video later.
- Users can upload recordings to the server. Completed eligible uploads appear in the catalog for everyone. Discogs is the chosen source for online album and genre enrichment.
- Uploading and managing an upload require Google sign-in in v1. Browsing and offline practice remain public.
- Automatic subtitle lookup in v1 uses title and metadata. If matching fails, ask the uploader to enter or correct the song details. If it still fails, offer an SRT upload with a format tip. There is no timing preview step in this workflow.
- The SRT fallback belongs to the server upload flow. There is no separate local LRC import workflow.

## Research and deferred ideas

- A PWA can be tested for locked-screen listening with one continuous audio track. The web microphone and page lifecycle make locked-screen scoring unreliable. Active offline practice targets an open app.
- Simultaneous playback and microphone capture can work, but audio from the phone speaker can reach the microphone. Headphones and device testing matter for karaoke scores. A transcript match is word feedback.
- LRCLIB is a free source of timed lyric candidates. Its terms do not grant rights to every lyric it returns. Any public offline package needs permission for both the recording and subtitles. Discogs supplies release metadata and has attribution, storage, and freshness terms.
- TinyASR is a candidate for drafting timed subtitles from uploaded audio. The English model at revision `7e3e169f9063fa15561e978c0a488ba9bf6d5f92` returned word timings for the six-second spoken demo in 0.39 seconds on the development Mac. It substituted one of twelve words. Singing over music still needs evaluation. The SRT fallback remains available for uploader-reviewed text.
- Chromaprint or a recognition API could identify recordings later. It is outside the v1 metadata matching flow. Automatically aligning lyrics to a cover is also deferred.
- Kokoro for English, Piper for Russian, and continuous spoken lesson audio were discussed as possible later listening features. The two agreed v1 exercises use song recordings.

See [the implementation plan](./IMPLEMENTATION_PLAN.md) for build order and acceptance checks.
