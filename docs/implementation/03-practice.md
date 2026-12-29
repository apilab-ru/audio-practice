# Practice modes

## 3. Shadow and Repeat

### Purpose

Let the learner listen to a phrase, repeat it, and see which words the app recognized.

### Requirements

- Play the recording from the cue start to its end and show the cue text.
- Stop playback before opening the microphone. Keep the subtitle visible during the attempt.
- Let the learner repeat the full phrase at their own pace. Keep recording past the original cue duration if the learner is still speaking or pauses briefly between words.
- Finish recording when the app detects the end of the learner's utterance or the learner presses **OK**. Show **OK** throughout the recording.
- Compare the transcript with the expected phrase. Distinguish missing, unexpected, and different words. Describe the result as word matching.
- Offer retry, replay, and skip. Treat silence or unusable audio as a retry state.
- Save attempts and the current cue on the device. Support the entire flow with a downloaded lesson and the app open.

### Verification

- Use a predictable transcript to test a match, each mismatch type, silence, retry, replay, and skip.
- Confirm that microphone capture begins after playback stops and that a reload restores the saved cue and attempts.
- Repeat a phrase more slowly than the original cue and pause briefly between words. Verify that recording captures the full response before scoring.
- Press **OK** before automatic completion and verify that the app stops recording and scores the audio captured so far.
- Complete the flow with real microphone input on both phones in airplane mode.

## 4. Karaoke

### Purpose

Let the learner practice continuously and review results by cue after playback.

### Requirements

- Play the recording continuously and highlight the active cue.
- Capture the microphone during playback. Assign recognized text to cue windows using playback-relative timing.
- Show results by cue after the session. Open a selected cue in Shadow and Repeat.
- Support offline practice with the app open. Locked-screen scoring is outside v1.
- Record phone and headphone limitations. Follow the release decision from step 1.

### Verification

- Test cue boundaries and per-cue scoring with a predictable timed transcript. Verify the jump to the selected cue in Shadow and Repeat.
- Verify simultaneous playback and capture with headphones on both target phones in airplane mode. Repeat without headphones and document the effect of playback leakage.
