# Functionality

This document describes how Audio Practice works now. Stable IDs identify each
rule. Update the affected rule before you change the behavior.

The code owns the exact interfaces. FastAPI generates the OpenAPI schema, and
[models.py](../apps/api/audio_practice/models.py) defines the database tables.

## 1. Scope

- A Vue web app for phones and computers. Learners can install it as a PWA.
- English songs with timed subtitles, called lessons.
- Two practice modes: Shadow and Repeat, and Karaoke.
- A public catalog, lessons saved on the device, and uploads from signed-in users.
- Speech recognition in the browser. The app does not send microphone audio to a server.

## 2. Navigation

**NAV-01.** The main navigation has Catalog, Downloads, Uploads, and Settings. The app opens Catalog when the device is online and Downloads when it is offline. Unknown addresses open Catalog.

**NAV-02.** On a wide screen, Catalog and Downloads show the list and the selected song side by side. On a narrow screen, a song opens on its own page.

**NAV-03.** Practice screens return to the screen that opened them. Escape goes back from a song page or a practice screen.

**NAV-04.** Screens show content-shaped placeholders while they load. A failed load shows an error and a retry action.

## 3. Catalog

**CAT-01.** The catalog lists published songs only. Browsing does not need an account.

**CAT-02.** Search matches part of a title or an artist. Filters select a genre and an album. The address keeps the search and the filters.

**CAT-03.** Genres have a stable key and a separate label. A filter uses the key, so a new label does not change its results.

**CAT-04.** A song row shows the cover, title, artist, and duration. The app capitalizes the first letter of titles and artists for display. Stored values do not change.

**CAT-05.** A prepared song has a cover only when its manifest gives a cover URL. An uploaded song uses [cover search](#8-metadata-and-covers). A song without a cover shows a placeholder.

**CAT-06.** Song details show the number of timed phrases, the download state, and the release information from Discogs when it is available.

## 4. Offline lessons

**OFF-01.** When the app opens online, a service worker stores the app shell and the speech model in the background. All lessons and both modes share the TinyASR model.

**OFF-02.** A download stores the complete recording, the subtitles, and the song details. The lesson shows **Ready offline** only after these files, the app shell, and the speech model are stored. The cover and the [word clips](#12-word-clips) are optional. The app asks the browser to keep this storage.

**OFF-03.** A failed download shows an error and a retry action. A retry keeps the model files that are already stored.

**OFF-04.** Downloads lists the saved lessons and works without a network. If the browser has removed a recording, the lesson shows **Download incomplete** and offers a retry.

**OFF-05.** Practice needs a saved lesson and always plays the saved copy. The app has no separate audio player.

**OFF-06.** A saved lesson shows its subtitles as an open list that the learner can collapse. The song page marks the phrase where the learner stopped. Selecting a line opens it in Shadow and Repeat.

**OFF-07.** Removing a download deletes the recording, subtitles, and cover from the device. It keeps the practice progress, the shared model, and the shared word clips.

**OFF-08.** A saved copy stays on the device after the song is withdrawn from the catalog.

**OFF-09.** A download also stores the word clips of the lesson. Lessons share the clips, so the app downloads only the clips that the device does not have. When the app opens online, it adds missing clips to the saved lessons in the background. This also applies to lessons from earlier versions.

## 5. Shadow and Repeat

**SHD-01.** The app plays one phrase with its text, stops playback, and then opens the microphone. Playback ends 0.2 seconds after the subtitle ends. The app shows **Your turn** and enables **OK** after the first microphone samples arrive. It keeps those samples in the recording. If no samples arrive within five seconds of opening the microphone, the app closes it and asks the learner to try again.

**SHD-02.** The learner repeats the phrase at their own pace. Recording ends when one of these occurs:

| Event                      | Limit                      |
| -------------------------- | -------------------------- |
| The learner selects **OK** | At any time                |
| The learner stops speaking | After 1.5 seconds of quiet |
| The learner does not speak | After 10 seconds           |
| The recording is too long  | After 45 seconds           |

**SHD-03.** Words light up while the learner speaks. If the device recognizes too slowly, the live highlights stop for that phrase. The app still checks the full recording.

**SHD-04.** The result follows the [word matching](#7-word-matching) rules. When the final check matches every word with no extra words, the app saves the attempt and starts the next phrase automatically. A single extra **of** between matched **out** and another matched word also allows automatic advance. The saved result still shows the extra word. For other results and for the last phrase, the app shows how many words matched and the number of attempts for the phrase.

**SHD-05.** **Try again** records another attempt without playback. **Replay phrase** discards the current recording, plays the phrase, and records again. **Next phrase** or **Skip** starts the next phrase at once. The last phrase offers **Start over**.

**SHD-06.** Before it plays a phrase, including after automatic advance, the app closes the microphone and suspends its audio processing until the next recording. Bluetooth headphones change from stereo to headset mode while their microphone is open. When the browser shows this change, the app waits until stereo returns, for five seconds at most. When the browser shows no change, the app waits for two seconds with the system default microphone. With a separate microphone selected in Settings, it waits at least one second on automatic advance. Other playback with a separate microphone starts after the microphone closes, unless the browser shows the change. On automatic advance the player moves to the new phrase before starting playback.

**SHD-07.** If no words are recognized, the app asks the learner to try again and does not save an attempt.

**SHD-08.** When the phone interrupts the microphone, the app reconnects it and continues the recording. It asks the learner to try again only if this fails. When the app moves to the background, the round stops.

**SHD-09.** The device stores the attempts and the current phrase. After a reload, the lesson opens at that phrase and waits for a tap. The app shows when speech recognition is loading and offers a retry if it fails, even when a previous result is visible. If the browser refuses to store progress, practice continues and a message tells the learner.

**SHD-10.** On a computer, Space starts or ends a recording, R replays the phrase, and the right arrow opens the next phrase.

**SHD-11.** In the result, the learner can select a word of the phrase to hear its [clip](#12-word-clips). This works for matched, different, and missing words, and without a network. A word without a clip is plain text. A word selected before the headphones return to stereo plays after the wait in SHD-06. A new word, a new recording, or another phrase stops the clip.

## 6. Karaoke

**KAR-01.** Karaoke opens the microphone, plays the saved song from the start, and moves through the lyrics. The app advises headphones, because without them the microphone also hears the singer.

**KAR-02.** The active line comes into view at its start time. The app dims the other lines. Recognized words light up and stay lit when the line moves on.

**KAR-03.** The app checks each line after it ends. The audio window of a line starts 0.3 seconds before the line and ends 0.8 seconds after it. A window has a maximum length of 20 seconds.

**KAR-04.** If the device recognizes a line too slowly, the live highlights stop for that line. The app still checks the line when its window closes.

**KAR-05.** **Pause** stops the song and closes the microphone. **Continue** resumes from the same position. The app also pauses when it moves to the background, when playback stops, or when it cannot reconnect the microphone.

**KAR-06.** The position bar moves the song during playback or a pause. The song moves when the drag ends. The arrow keys move it by five seconds.

**KAR-07.** After a jump, the app checks only the lines that the learner sings from their start. It does not count skipped lines. A line that is sung again replaces its earlier result.

**KAR-08.** The screen stays on during the song where the browser supports it.

**KAR-09.** The result appears at the end of the song or after **Finish**. It counts only the lines that have ended. It shows:

- the share of matched words
- the number of matched, different, and missing words
- up to 12 words that the learner missed most often
- each line with its matched words, which opens in Shadow and Repeat
- the number of lines that the app could not check and did not count

**KAR-10.** The app does not store Karaoke results.

## 7. Word matching

**WORD-01.** Both modes compare the recognized text with the subtitle text and label each word.

| Result     | Meaning                                      |
| ---------- | -------------------------------------------- |
| Matched    | The app heard the expected word              |
| Different  | The app heard another word and shows it      |
| Missing    | The app did not hear the word                |
| Extra word | The app heard a word that is not in the line |

**WORD-02.** Matching ignores letter case, punctuation, and different spacing, such as `into` for `in to`.

**WORD-03.** Several heard words count as one difference when together they resemble one expected word. When recognition joins two words and one is intact, the app can match the intact word and mark the other as different if its spelling is similar. Similar words show which letters differ.

**WORD-04.** Extra words do not change the total number of words. The result describes word matching, not pronunciation, and tells the learner that recognition can mishear words.

## 8. Metadata and covers

**META-01.** The worker reads the title, artist, album, genre, and duration from the file. It keeps a genre only if the catalog already has it.

**META-02.** If the title or artist tag is missing, the worker reads the file name. It removes a download site name from the end and splits the name at dashes with spaces around them.

**META-03.** The worker reads the first part of a file name as the artist and the second part as the title. If the order is not certain, it also tries the reverse order. It uses the first order that a subtitle or Discogs match confirms.

**META-04.** Discogs adds the release, year, genres, and styles when the tracklist contains the song. If no release matches the album, the worker searches again without it. The app links to the source and hides this data after five hours. Saved lessons do not contain it.

**META-05.** An uploaded song uses the cover from its file. Otherwise, the server searches Cover Art Archive by the album, then the Discogs release title, then the song title. The server keeps the image that it finds for a published song. If the archive is unavailable, the next request tries again.

## 9. Accounts and uploads

**UPL-01.** Uploading needs a Google sign-in. A session lasts seven days or until the user signs out. Any Google account can upload.

**UPL-02.** Only the owner can see the upload status, correct the details, add subtitles, withdraw the song, or delete it.

**UPL-03.** An upload has one audio file and a confirmation that the user has permission to share it. The app selects the confirmation by default and rejects the upload if the user clears it.

| File      | Formats                       | Maximum size |
| --------- | ----------------------------- | ------------ |
| Recording | MP3, WAV, AAC, M4A, FLAC, Ogg | 50 MiB       |
| Subtitles | SRT in UTF-8                  | 256 KiB      |

**UPL-04.** An upload has one of these states:

| State             | Meaning                                         | Next step                               |
| ----------------- | ----------------------------------------------- | --------------------------------------- |
| `queued`          | Waits for the worker                            | Processing                              |
| `processing`      | The worker reads the file and finds subtitles   | Publication, or a request to the owner  |
| `needs_metadata`  | No clear subtitle match                         | The owner corrects the song details     |
| `needs_subtitles` | No match after a correction                     | The owner adds SRT or edits the details |
| `published`       | Public in the catalog                           | The owner can withdraw it               |
| `failed`          | The file is not valid, or three attempts failed | The owner can cancel it                 |
| `withdrawn`       | Not public                                      | The owner can delete it permanently     |

**UPL-05.** The worker publishes a song as soon as it has valid subtitles. The owner does not confirm an automatic match.

**UPL-06.** A correction or new subtitles use the same recording. The owner does not upload the audio again. A corrected title, artist, or album starts the Discogs and subtitle searches again.

**UPL-07.** The upload screen updates the status while the worker processes the file. After a reload, it returns to the same upload. The list shows all recordings of the owner, newest first.

**UPL-08.** When a song is published, the app saves the lesson on the device that uploaded it. If the owner has left the upload screen, the app saves the lesson when the owner next opens Uploads or the song. It does not save the lesson again after the owner removes it.

**UPL-09.** Withdrawal removes public access to the song, its cover, and its recording. It also stops pending processing. Permanent deletion asks for confirmation and removes the song, subtitles, recording, and cover from the server.

## 10. Subtitles

**SUB-01.** The worker looks for timed subtitles in this order:

1. Prepared catalog songs with the same title, artist, and version, and a duration within 0.75 seconds. The match must be unique.
2. [LRCLIB](https://lrclib.net/docs) recordings with the same title and artist, and a duration within 3 seconds.

**SUB-02.** Recordings from the stated album have priority. If LRCLIB has no match from that album, the worker uses the closest duration.

**SUB-03.** The owner can submit an SRT file. The cues must have increasing numbers and start times and must be within the recording. An error names the cue when possible and leaves the upload open for another file.

**SUB-04.** The owner can generate a subtitle draft for a recording up to 20 minutes long. The browser retrieves the recording through an owner-only route and runs Zipformer Small on the device. If the browser cannot decode the recording or the model finds no words, the app asks the owner to upload an SRT file.

**SUB-05.** The browser saves the generated draft to the owner’s upload. The draft is private. The owner can edit it on the page or download it. The song is published only after the owner submits the subtitles. The page keeps the edited text after a validation error.

## 11. Privacy and monitoring

**PRIV-01.** Practice and subtitle draft recognition run on the device. Attempts and progress stay in the browser.

**PRIV-02.** The server keeps the Google account ID of a user and no name or email address. The session cookie is not available to scripts, and the server stores only a digest of its token.

**PRIV-03.** Sentry receives errors, traces, and logs only when its address is configured. The web app reports to one project. The API and the worker report to another.

**PRIV-04.** Monitoring data can contain the song ID. The app removes search text, upload IDs, account data, cookies, headers, request content, and the browser version. To discard IP addresses, also apply the [project settings](DEPLOYMENT.md#error-monitoring).

**PRIV-05.** Production records 10% of traces. Other environments record all traces. Requests to other services do not contain trace headers.

**PRIV-06.** Sentry receives a session recording only when an error occurs. The recording masks text and input and blocks media. It stops while the address contains search text.

## 12. Settings

**SET-01.** Settings lists the system default and microphones the browser makes available. The learner can grant microphone access from this page to show available inputs. The app releases the microphone after reading the list.

**SET-02.** The choice stays in this browser and applies to Shadow and Repeat and Karaoke. The learner can choose a separate input, such as the built-in microphone, while using headphones for playback. When the selected input is unavailable, the app asks the learner to reconnect it or change the choice in Settings.

## 13. Word clips

**CLIP-01.** A word clip is a short MP3 file in which a synthetic voice says one word. The worker makes the clips with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) after a song is published. Publication does not wait for the clips.

**CLIP-02.** The phrase decides the pronunciation. For example, `lives` sounds different in `he lives` and `a thousand lives`. Words are spoken with their full stress, except short forms such as `a` and `the`.

**CLIP-03.** The server keeps one clip for each pronunciation and uses it in all songs. It makes a clip only when no song has needed that pronunciation before. Deleting a song does not delete clips.

**CLIP-04.** The worker also makes clips for songs that were published earlier. Uploads that wait for processing have priority.

**CLIP-05.** If the worker cannot say a word, that word has no clip. If the voice model is not installed, songs have no clips and the rest of the app works as usual.
