# Practice modes

## 3. Shadow and Repeat

### Purpose

Let the learner listen to a phrase, repeat it, and see which words the app recognized.

### Requirements

- Play the recording from the cue start to 0.4 seconds after its end and show the cue text. Headphones play the sound late, and singers often hold the last word.
- Stop playback before opening the microphone. Keep the subtitle visible during the attempt.
- Let the learner repeat the full phrase at their own pace. Keep recording past the original cue duration if the learner is still speaking or pauses briefly between words.
- Finish recording when the app detects the end of the learner's utterance or the learner presses **OK**. Show **OK** throughout the recording.
- Highlight each word of the phrase after the app recognizes it while the learner repeats. Keep the matched words highlighted in the result. Clear the highlights before the next attempt. Stop the live highlights for a phrase if the device recognizes too slowly, and still show the result.
- Compare the transcript with the expected phrase. Distinguish missing, unexpected, and different words. Ignore spaces that the recognizer places differently, such as `into` for `in to`. Show several heard words as one difference when together they resemble one expected word. Mark the letters that differ in similar words. Describe the result as word matching.
- Show the subtitles of a downloaded lesson on the song page. Show them open at first and let the learner collapse them. Mark the phrase where the learner stopped. Open Shadow and Repeat at a phrase when the learner selects its line.
- Start the next phrase at once when the learner selects **Next phrase** or **Skip**. Start the first phrase at once when the learner returns to it. After a reload, wait for a tap because browsers block automatic playback.
- Close the microphone before playback starts. Then wait one second so that Bluetooth headphones can return from headset mode to stereo. Skip the wait when the microphone has been closed for longer.
- Keep the practice buttons at the bottom of the screen within reach of the thumb. Keep them visible while the page scrolls and in the same place during each stage. Do not cover the end of the page.
- Always show **Replay phrase**. During playback, start the phrase again. During recording, discard the recording, play the phrase, and record again.
- When the phone interrupts the microphone, reconnect it and continue the same recording. Ask the learner to try again only when this fails.
- Offer retry, replay, and skip. Treat silence or unusable audio as a retry state.
- Save attempts and the current cue on the device. Support the entire flow with a downloaded lesson and the app open.

### Delivery slices

Practice always plays the saved copy of a lesson. This gives online and offline practice one playback path.

- **3A. One phrase.** Play a cue, record until the learner presses **OK**, recognize the phrase, and show the word results. Offer retry, replay, and skip. Use a predictable recognizer in tests and the speech lab's recognizer in the app.
- **3B. Progress.** Save attempts and the current cue in IndexedDB. Restore them after a reload.
- **3C. Offline model.** Cache the pinned model in the background when the application opens online and share it across lessons and modes. Verify each file's checksum when building the deployment image. Request persistent browser storage when saving a lesson. Complete a new lesson download only when the lesson and the shared model are stored.
- **3D. Automatic finish.** Detect the end of the utterance from the microphone level. Keep **OK** available.

### Verification

- Use a predictable transcript to test a match, each mismatch type, silence, retry, replay, and skip.
- Stop at a phrase, return to the song page, and verify that the open subtitles mark it. Select another line and verify that practice opens there and that a reload keeps later progress.
- On a phone-sized screen, verify that the buttons stay at the bottom during each stage and leave the end of a long result readable.
- Repeat part of a phrase and verify that only the recognized words are highlighted before the recording ends.
- Confirm that microphone capture begins after playback stops and that a reload restores the saved cue and attempts.
- Repeat a phrase more slowly than the original cue and pause briefly between words. Verify that recording captures the full response before scoring.
- Interrupt the audio processing and the microphone during a recording. Verify that the recording continues without a message.
- Press **OK** before automatic completion and verify that the app stops recording and scores the audio captured so far.
- Complete the flow with real microphone input on both phones in airplane mode.

## 4. Karaoke

### Purpose

Let the learner sing along with the whole song and see which words the app recognized.

### Requirements

- Open Karaoke from the song page of a downloaded lesson. Play the saved copy so that the mode works like Shadow and Repeat.
- Open the microphone, then play the recording from the start. Keep both on until the song ends or the learner selects **Finish**.
- Show the lyrics on a dark screen in large type. Move the active line into view at its start time. Dim the other lines.
- Highlight each word of the active line after the app recognizes it. Keep the highlights when the line moves on. Use the same word matching as Shadow and Repeat.
- Cut the captured audio into one window for each cue by the playback position. Start each window shortly before the cue and end it shortly after the cue, because the learner sings slightly late. Recognize the full window after it closes.
- Stop the live highlights for a line if the device recognizes too slowly. Still check the line after its window closes.
- Offer **Pause** and **Continue**. Pause and close the microphone when the app moves to the background, playback stops, or the microphone is interrupted. Continue from the same position.
- Let the learner move the song with the position bar while it plays or is paused. Show the current time and the length. Move the song when the drag ends. Move by five seconds with the arrow keys.
- After a jump, check only the lines that the learner sings from their start. Leave skipped lines out of the result. When the learner sings a line again, replace its earlier result.
- Keep the screen awake while the song plays, where the browser supports it.
- After the song, show the share of matched words and the number of matched, different, and missing words. List the words that the learner missed most often. Show each line with its matched words. Open a selected line in Shadow and Repeat.
- After **Finish**, count only the lines that ended before that moment. Leave a line out of the result if its recognition failed, and tell the learner.
- Tell the learner to use headphones. Without them the microphone also hears the singer, and the app can count those words.
- Support offline practice with the app open. Locked-screen scoring is outside v1. Karaoke results are not stored.
- Record phone and headphone limitations. Follow the playback leakage results from step 1.

### Verification

- Test cue windows and word statistics with predictable input.
- Sing with a predictable transcript. Verify the active line, the live highlights, the statistics, and the jump to the selected line in Shadow and Repeat.
- Jump forward and verify that the skipped line is not in the result. Jump back, sing a line again, and verify that its new result replaces the old one.
- Pause and verify that the microphone closes. Continue and verify that the song resumes from the same position.
- Verify simultaneous playback and capture with headphones on both target phones in airplane mode. Repeat without headphones and document the effect of playback leakage.
- Sing a full song on both phones. Record how many correctly sung words the model misses, because it was trained on speech.
