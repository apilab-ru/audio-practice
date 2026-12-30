# Practice modes

## 3. Shadow and Repeat

### Purpose

Let the learner listen to a phrase, repeat it, and see which words the app recognized.

### Requirements

- Play the recording from the cue start to its end and show the cue text.
- Stop playback before opening the microphone. Keep the subtitle visible during the attempt.
- Let the learner repeat the full phrase at their own pace. Keep recording past the original cue duration if the learner is still speaking or pauses briefly between words.
- Finish recording when the app detects the end of the learner's utterance or the learner presses **OK**. Show **OK** throughout the recording.
- Highlight each word of the phrase after the app recognizes it while the learner repeats. Keep the matched words highlighted in the result. Clear the highlights before the next attempt. Stop the live highlights for a phrase if the device recognizes too slowly, and still show the result.
- Compare the transcript with the expected phrase. Distinguish missing, unexpected, and different words. Ignore spaces that the recognizer places differently, such as `into` for `in to`. Show several heard words as one difference when together they resemble one expected word. Mark the letters that differ in similar words. Describe the result as word matching.
- Show the subtitles of a downloaded lesson on the song page. Keep them collapsed until the learner opens them. Mark the phrase where the learner stopped. Open Shadow and Repeat at a phrase when the learner selects its line.
- Start the next phrase at once when the learner selects **Next phrase** or **Skip**. Start the first phrase at once when the learner returns to it. After a reload, wait for a tap because browsers block automatic playback.
- Close the microphone before playback starts. Then wait one second so that Bluetooth headphones can return from headset mode to stereo. Skip the wait when the microphone has been closed for longer.
- Keep the practice buttons at the bottom of the screen within reach of the thumb. Keep them visible while the page scrolls and in the same place during each stage. Do not cover the end of the page.
- Always show **Replay phrase**. During playback, start the phrase again. During recording, discard the recording, play the phrase, and record again.
- Offer retry, replay, and skip. Treat silence or unusable audio as a retry state.
- Save attempts and the current cue on the device. Support the entire flow with a downloaded lesson and the app open.

### Delivery slices

Practice always plays the saved copy of a lesson. This gives online and offline practice one playback path.

- **3A. One phrase.** Play a cue, record until the learner presses **OK**, recognize the phrase, and show the word results. Offer retry, replay, and skip. Use a predictable recognizer in tests and the speech lab's recognizer in the app.
- **3B. Progress.** Save attempts and the current cue in IndexedDB. Restore them after a reload.
- **3C. Offline model.** Install the approved model version once and share it across lessons. Verify each file's checksum. Request persistent browser storage. Show practice as ready offline only when the lesson and the model are stored.
- **3D. Automatic finish.** Detect the end of the utterance from the microphone level. Keep **OK** available.

### Verification

- Use a predictable transcript to test a match, each mismatch type, silence, retry, replay, and skip.
- Stop at a phrase, return to the song page, and verify that the opened subtitles mark it. Select another line and verify that practice opens there and that a reload keeps later progress.
- On a phone-sized screen, verify that the buttons stay at the bottom during each stage and leave the end of a long result readable.
- Repeat part of a phrase and verify that only the recognized words are highlighted before the recording ends.
- Confirm that microphone capture begins after playback stops and that a reload restores the saved cue and attempts.
- Repeat a phrase more slowly than the original cue and pause briefly between words. Verify that recording captures the full response before scoring.
- Press **OK** before automatic completion and verify that the app stops recording and scores the audio captured so far.
- Complete the flow with real microphone input on both phones in airplane mode.

## 4. Karaoke

### Purpose

Let the learner practice continuously and review results by cue after playback.

### Requirements

- Play the recording continuously and highlight the active cue.
- Capture the microphone during playback. Cut the captured audio into cue windows using the playback position. Recognize each window with the Shadow and Repeat recognizer.
- Show results by cue after the session. Open a selected cue in Shadow and Repeat.
- Support offline practice with the app open. Locked-screen scoring is outside v1.
- Record phone and headphone limitations. Follow the playback leakage results from step 1.

### Verification

- Test cue boundaries and per-cue scoring with a predictable timed transcript. Verify the jump to the selected cue in Shadow and Repeat.
- Verify simultaneous playback and capture with headphones on both target phones in airplane mode. Repeat without headphones and document the effect of playback leakage.
