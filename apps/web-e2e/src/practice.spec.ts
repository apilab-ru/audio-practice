import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { workspaceRoot } from '@nx/devkit';
import { speechModelFiles } from './speech-model-fixture';

const lesson = {
  songId: 'practice-example',
  title: 'Morning Train',
  artist: 'Audio Practice',
  album: null,
  genres: [],
  durationMs: 6000,
  coverUrl: null,
  media: { kind: 'audio', contentType: 'audio/mpeg', url: '/songs/practice-example/media/' },
  cues: [
    { id: '1', startMs: 0, endMs: 1000, text: 'The morning train is waiting.' },
    { id: '2', startMs: 3000, endMs: 4000, text: 'We have time to find a seat.' },
  ],
};

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

// Replaces the speech model. It hears whatever the test server currently reports.
const PREDICTABLE_RECOGNIZER = `
self.onmessage = async ({ data }) => {
  if (data.type === 'prepare') {
    const response = await fetch('/test/recognition-ready');
    self.postMessage(response.ok
      ? { type: 'ready', bytes: 1 }
      : { type: 'error', message: 'Recognition unavailable' });
  } else {
    const response = await fetch('/test/transcript');
    self.postMessage({ type: 'result', text: await response.text() });
  }
};`;

interface MicrophoneLog {
  playerWasPaused: boolean[];
  positions: number[];
  requestedDevices: string[];
  playRequests: { position: number; seeking: boolean; captureState?: AudioContextState }[];
  closedAt: number;
  playedAt: number;
  openTracks: () => number;
  suspendAudio: () => Promise<void>;
  endTrack: () => void;
  setLevel: (level: number) => void;
  releaseSamples: () => void;
  disconnectBuiltIn: () => void;
}

interface SpokenText {
  heard: string;
  prepare?: () => Promise<boolean>;
}

type WordClips = Record<string, (string | null)[]>;

/** Serve the production app, one lesson, and the predictable recognizer. */
async function startServer(
  speech: SpokenText,
  cues = lesson.cues,
  wordClips: WordClips = {},
): Promise<{ server: Server; origin: string }> {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path === '/api/songs/practice-example') {
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ ...lesson, cues, wordClips }));
    } else if (path.startsWith('/api/word-clips/')) {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);
    } else if (path === '/api/songs/practice-example/media/') {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);
    } else if (path === '/speech-recognizer.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(PREDICTABLE_RECOGNIZER);
    } else if (Object.hasOwn(speechModelFiles, path)) {
      response
        .writeHead(200, { 'Content-Type': 'application/octet-stream' })
        .end(speechModelFiles[path]);
    } else if (path === '/test/transcript') {
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end(speech.heard);
    } else if (path === '/test/recognition-ready') {
      const ready = await speech.prepare?.();
      response.writeHead(ready === false ? 503 : 200, { 'Cache-Control': 'no-store' }).end();
    } else {
      const asset = path === '/' ? '/index.html' : path;

      try {
        const data = await readFile(join(workspaceRoot, 'apps/web/dist', asset));
        response
          .writeHead(200, {
            'Content-Type': contentTypes[extname(asset)] ?? 'application/octet-stream',
          })
          .end(data);
      } catch {
        response.writeHead(404).end();
      }
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** Replace the hardware microphone with a tone and log the player state at each opening. */
async function replaceMicrophone(page: Page, holdSamples = false): Promise<void> {
  await page.addInitScript((samplesHeld): void => {
    const tracks: MediaStreamTrack[] = [];
    let level = 0.3;
    let gain: GainNode | undefined;
    let appAudio: BaseAudioContext | undefined;
    let accessGranted = false;
    let builtInAvailable = true;
    const log: MicrophoneLog = {
      playerWasPaused: [],
      positions: [],
      requestedDevices: [],
      playRequests: [],
      closedAt: 0,
      playedAt: 0,
      openTracks: () => tracks.filter(({ readyState }) => readyState === 'live').length,
      suspendAudio: async () => (appAudio as AudioContext).suspend(),
      endTrack: () => {
        const track = tracks.at(-1);
        track?.stop();
        // A page that stops a track gets no event. The phone sends one.
        track?.dispatchEvent(new Event('ended'));
      },
      setLevel: (value) => {
        level = value;

        if (gain) gain.gain.value = value;
      },
      releaseSamples: () => {
        samplesHeld = false;
      },
      disconnectBuiltIn: () => {
        builtInAvailable = false;
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      },
    };
    Object.assign(window, { microphoneLog: log });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (): Promise<void> {
      log.playRequests.push({
        position: this.currentTime,
        seeking: this.seeking,
        captureState: appAudio?.state,
      });

      return play.call(this);
    };
    document.addEventListener(
      'playing',
      (): void => {
        log.playedAt = performance.now();
      },
      true,
    );
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(context: BaseAudioContext, name: string) {
        super(context, name);
        appAudio = context;
        if (samplesHeld) {
          this.port.addEventListener('message', (event): void => {
            if (samplesHeld) event.stopImmediatePropagation();
          });
        }
      }
    };
    MediaDevices.prototype.enumerateDevices = async (): Promise<MediaDeviceInfo[]> => {
      if (!accessGranted) return [];

      const inputs = [{ deviceId: 'headset', label: 'Bluetooth headset' }];

      if (builtInAvailable) inputs.unshift({ deviceId: 'built-in', label: 'Built-in microphone' });

      return inputs.map(
        (input) => ({ ...input, kind: 'audioinput', groupId: '' }) as MediaDeviceInfo,
      );
    };
    // WebKit can drop a function that is set on navigator.mediaDevices itself.
    MediaDevices.prototype.getUserMedia = async (constraints): Promise<MediaStream> => {
      const exact = (constraints?.audio as MediaTrackConstraints | undefined)?.deviceId as
        | { exact?: string }
        | undefined;
      const deviceId = exact?.exact ?? '';
      log.requestedDevices.push(deviceId);

      if (deviceId === 'built-in' && !builtInAvailable) {
        throw new DOMException('Input unavailable', 'OverconstrainedError');
      }

      accessGranted = true;
      const player = document.querySelector('audio');
      log.playerWasPaused.push(player?.paused ?? false);
      log.positions.push(player?.currentTime ?? -1);
      const context = new AudioContext();
      const tone = context.createOscillator();
      const output = context.createMediaStreamDestination();
      gain = context.createGain();
      gain.gain.value = level;
      tone.connect(gain).connect(output);
      tone.start();
      const [track] = output.stream.getTracks();
      const stop = track.stop.bind(track);
      track.stop = (): void => {
        log.closedAt = performance.now();
        stop();
      };
      tracks.push(track);

      return output.stream;
    };
  }, holdSamples);
}

/** Read a value from the microphone log in the page. */
function readLog<T>(page: Page, read: (log: MicrophoneLog) => T): Promise<T> {
  return page.evaluate(`(${read.toString()})(window.microphoneLog)`) as Promise<T>;
}

/** Read the stored cue for the lesson, as the app finds it after a reload. */
function readStoredCue(page: Page): Promise<string | undefined> {
  return page.evaluate(
    () =>
      new Promise<string | undefined>((resolve, reject) => {
        const opening = indexedDB.open('audio-practice-progress');
        opening.onerror = (): void => reject(opening.error);
        opening.onsuccess = (): void => {
          const database = opening.result;
          const reading = database
            .transaction('positions')
            .objectStore('positions')
            .get('practice-example');
          reading.onerror = (): void => reject(reading.error);
          reading.onsuccess = (): void => {
            database.close();
            resolve(reading.result?.cueId);
          };
        };
      }),
  );
}

/** Save the lesson and open its practice page. */
async function openPractice(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/#/songs/practice-example`);
  await expect(page.getByRole('link', { name: 'Shadow and Repeat' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Download for offline' }).click();
  await page.getByRole('link', { name: 'Shadow and Repeat' }).click();
  await expect(page.getByRole('button', { name: 'Listen and repeat' })).toBeEnabled();
}

/** Save the lesson and open its karaoke page. */
async function openKaraoke(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/#/songs/practice-example`);
  await page.getByRole('button', { name: 'Download for offline' }).click();
  await page.getByRole('link', { name: 'Karaoke' }).click();
  await expect(page.getByRole('button', { name: 'Start singing' })).toBeEnabled();
}

/** Read the playback position of the song in seconds. */
function readPlayerPosition(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelector('audio')?.currentTime ?? 0);
}

test('scores phrases, advances on a full match, and restores progress', async ({ page }) => {
  const speech = { heard: 'THE MORNING TRAIN IS WAITING NOW' };
  const { server, origin } = await startServer(speech);

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    const ok = page.getByRole('button', { name: 'OK' });
    const words = page.getByRole('list', { name: 'Word matching' }).getByRole('listitem');

    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await expect(ok).toBeEnabled();
    await expect(page.getByText('The morning train is waiting.')).toBeVisible();
    expect(await readLog(page, (log) => log.playerWasPaused)).toEqual([true]);
    const [stoppedAt] = await readLog(page, (log) => log.positions);
    expect(stoppedAt).toBeGreaterThanOrEqual(1.2);
    expect(stoppedAt).toBeLessThan(1.35);

    await ok.click();
    await expect(page.getByText('5 of 5 words matched')).toBeVisible();
    await expect(words.last()).toHaveText(/now\s*extra word/);
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);

    speech.heard = 'MORNING BRAIN IS NOW WAITING';
    await page.getByRole('button', { name: 'Try again' }).click();
    await ok.click();
    await expect(page.getByText('3 of 5 words matched')).toBeVisible();
    await expect(words).toHaveText([
      /The\s*missing/,
      /morning\s*matched/,
      /train\s*heard\s*brain/,
      /is\s*matched/,
      /now\s*extra word/,
      /waiting\s*matched/,
    ]);
    await expect(page.getByText('Attempts for this phrase: 2.')).toBeVisible();

    speech.heard = '';
    await page.getByRole('button', { name: 'Replay phrase' }).click();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await ok.click();
    await expect(page.getByRole('alert')).toContainText('No words were recognized');
    await expect(words).toHaveCount(0);

    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByText('We have time to find a seat.')).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await expect(ok).toBeEnabled();
    const position = (await readLog(page, (log) => log.positions)).at(-1);
    expect(position).toBeGreaterThanOrEqual(4.2);
    expect(position).toBeLessThan(4.35);
    await expect.poll(() => readStoredCue(page)).toBe('2');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Listen and repeat' })).toBeEnabled();

    speech.heard = 'THE MORNING TRAIN IS WAITING';
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await expect(ok).toBeEnabled();
    const playCount = await readLog(page, (log) => log.playRequests.length);
    await ok.click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Getting the sound ready…');
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await expect
      .poll(() => readLog(page, (log) => log.playedAt - log.closedAt))
      .toBeGreaterThanOrEqual(2_000);
    await expect(ok).toBeEnabled();
    const calls = await readLog(page, (log) => log.playRequests);
    expect(calls.slice(playCount)).toEqual([
      { position: 3, seeking: false, captureState: 'suspended' },
    ]);
    await expect.poll(() => readStoredCue(page)).toBe('2');

    speech.heard = 'WE HAVE TIME TO FIND A SEAT';
    await ok.click();
    await expect(page.getByText('7 of 7 words matched')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start over' })).toBeEnabled();

    await page.getByRole('link', { name: 'Back to song' }).click();
    await page.getByRole('link', { name: 'The morning train is waiting.' }).click();
    await expect(page.getByText('Attempts for this phrase: 3.')).toBeVisible();
  } finally {
    server.close();
  }
});

test('advances after a recognized “out of” and keeps the extra word in the result', async ({
  page,
}) => {
  const first = { ...lesson.cues[0], text: 'We ran out the door.' };
  const { server, origin } = await startServer({ heard: 'WE RAN OUT OF THE DOOR' }, [
    first,
    lesson.cues[1],
  ]);

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    const ok = page.getByRole('button', { name: 'OK' });
    await expect(ok).toBeEnabled();

    await ok.click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(ok).toBeEnabled();

    await page.getByRole('link', { name: 'Back to song' }).click();
    await page.getByRole('link', { name: /We ran out the door/ }).click();
    await expect(page.getByText('5 of 5 words matched')).toBeVisible();
    const words = page.getByRole('list', { name: 'Word matching' }).getByRole('listitem');
    await expect(words.nth(3)).toHaveText(/^\s*of\s*extra word\s*$/);
  } finally {
    server.close();
  }
});

test('uses the microphone chosen in Settings and the shorter automatic advance delay', async ({
  page,
}) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN IS WAITING' });

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await replaceMicrophone(page);
    await page.goto(`${origin}/#/catalog`);
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    const input = page.getByRole('combobox', { name: 'Microphone input' });
    await expect(input).toHaveValue('');
    expect(await readLog(page, (log) => log.requestedDevices)).toEqual([]);
    await page.getByRole('button', { name: 'Allow microphone access' }).click();
    await input.selectOption({ label: 'Built-in microphone' });
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);
    await page.reload();
    await expect(input).toHaveValue('built-in');

    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    const ok = page.getByRole('button', { name: 'OK' });
    await expect(ok).toBeEnabled();
    await ok.click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(ok).toBeEnabled();
    const elapsed = await readLog(page, (log) => log.playedAt - log.closedAt);
    expect(elapsed).toBeGreaterThanOrEqual(1_000);
    expect(elapsed).toBeLessThan(2_000);
    expect(await readLog(page, (log) => log.playRequests.at(-1)?.captureState)).toBe('suspended');
    expect(await readLog(page, (log) => log.requestedDevices)).toEqual(['built-in', 'built-in']);

    await page.getByRole('link', { name: 'Back to song' }).click();
    await page.getByRole('link', { name: 'Karaoke' }).click();
    await page.getByRole('button', { name: 'Start singing' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeEnabled();
    expect(await readLog(page, (log) => log.requestedDevices)).toEqual([
      'built-in',
      'built-in',
      'built-in',
    ]);
    await page.getByRole('button', { name: 'Pause' }).click();
    await readLog(page, (log) => log.disconnectBuiltIn());
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('alert')).toContainText('The selected microphone is unavailable');
    expect(await readLog(page, (log) => log.requestedDevices)).toEqual([
      'built-in',
      'built-in',
      'built-in',
      'built-in',
    ]);

    await page.goto(`${origin}/#/settings`);
    await expect(
      input.getByRole('option', { name: 'Saved microphone (unavailable)' }),
    ).toBeAttached();
    await input.selectOption({ label: 'System default' });
    await page.reload();
    await expect(input).toHaveValue('');
  } finally {
    server.close();
  }
});

test('highlights the words of the phrase while the learner repeats them', async ({ page }) => {
  const speech = { heard: 'THE MORNING' };
  const { server, origin } = await startServer(speech);

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    const highlighted = page.locator('.spoken-phrase-matched');
    const status = page.getByRole('status');

    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(status).toHaveText('Listen…');
    await expect(highlighted).toHaveCount(0);
    await expect(highlighted).toHaveText(['The', 'morning']);
    await expect(status).toHaveText(/^Your turn/);

    speech.heard = 'THE MORNING BRAIN IS WAITING';
    await expect(highlighted).toHaveText(['The', 'morning', 'is', 'waiting.']);
    await expect(status).toHaveText(/^Your turn/);

    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText('4 of 5 words matched')).toBeVisible();
    await expect(highlighted).toHaveText(['The', 'morning', 'is', 'waiting.']);

    await page.getByRole('button', { name: 'Replay phrase' }).click();
    await expect(status).toHaveText('Listen…');
    await expect(highlighted).toHaveCount(0);
  } finally {
    server.close();
  }
});

test('replays the phrase at any time', async ({ page }) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN' });

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    const replay = page.getByRole('button', { name: 'Replay phrase' });
    const ok = page.getByRole('button', { name: 'OK' });
    const status = page.getByRole('status');

    await expect(replay).toBeEnabled();
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(status).toHaveText('Listen…');
    await page.waitForTimeout(500);
    await replay.click();
    await expect(status).toHaveText('Listen…');
    await expect(ok).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    const [stoppedAt] = await readLog(page, (log) => log.positions);
    expect(stoppedAt).toBeGreaterThan(0.9);

    // Headphones return to stereo between the recording and the playback.
    await replay.click();
    await expect(status).toHaveText('Getting the sound ready…');
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);
    await expect(status).toHaveText('Listen…');
    await expect
      .poll(() => readLog(page, (log) => log.playedAt - log.closedAt))
      .toBeGreaterThanOrEqual(2_000);
    await expect(ok).toBeEnabled();
    expect(await readLog(page, (log) => log.playerWasPaused)).toEqual([true, true]);
    await ok.click();
    await expect(page.getByText('Attempts for this phrase: 1.')).toBeVisible();
    await expect(replay).toBeEnabled();

    await replay.click();
    await expect(status).toHaveText('Listen…');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(ok).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(replay).toBeEnabled();
  } finally {
    server.close();
  }
});

test('continues the recording after the phone interrupts the microphone', async ({ page }) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN IS' });

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    const status = page.getByRole('status');
    const highlighted = page.locator('.spoken-phrase-matched');
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(status).toHaveText(/^Your turn/);

    await readLog(page, (log) => log.suspendAudio());
    // Words appear only when samples arrive again.
    await expect(highlighted).toHaveCount(4);
    await expect(status).toHaveText(/^Your turn/);

    await readLog(page, (log) => log.endTrack());
    await expect.poll(() => readLog(page, (log) => log.openTracks())).toBe(1);
    await expect(status).toHaveText(/^Your turn/);
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText('4 of 5 words matched')).toBeVisible();
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);
  } finally {
    server.close();
  }
});

test('plays the clip of a word of the phrase and stops it for a new recording', async ({
  page,
  context,
}) => {
  const clips = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(32));
  const speech = { heard: 'MORNING BRAIN IS NOW WAITING' };
  const { server, origin } = await startServer(speech, lesson.cues, { '1': [...clips, null] });

  try {
    await replaceMicrophone(page);
    await page.addInitScript((): void => {
      const players = new Set<HTMLMediaElement>();
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (): Promise<void> {
        // The song player is part of the page. The clip player is not.
        if (!this.isConnected) players.add(this);

        return play.call(this);
      };
      Object.assign(window, {
        clipIsPlaying: () => [...players].some(({ paused, currentTime }) => !paused && currentTime),
      });
    });
    const clipIsPlaying = (): Promise<boolean> =>
      page.evaluate(() =>
        Boolean((window as unknown as { clipIsPlaying: () => boolean }).clipIsPlaying()),
      );
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText('3 of 5 words matched')).toBeVisible();

    const words = page.getByRole('list', { name: 'Word matching' });
    await expect(words.getByRole('button')).toHaveCount(4);
    await expect(words.getByRole('button', { name: 'Play The, missing' })).toBeVisible();
    await expect(words.getByRole('button', { name: 'Play morning, matched' })).toBeVisible();
    await expect(words.getByRole('button', { name: /now|waiting/ })).toHaveCount(0);

    await context.setOffline(true);
    expect(await clipIsPlaying()).toBe(false);
    await words.getByRole('button', { name: 'Play train, heard brain' }).click();
    await expect.poll(clipIsPlaying).toBe(true);
    const elapsed = await readLog(page, (log) => performance.now() - log.closedAt);
    expect(elapsed).toBeGreaterThanOrEqual(2_000);
    await context.setOffline(false);

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(clipIsPlaying).toBe(false);
  } finally {
    await context.setOffline(false);
    server.close();
  }
});

test('shows a word heard as two words as one difference', async ({ page }) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN IS WAIT IN' });

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText('4 of 5 words matched')).toBeVisible();
    const words = page.getByRole('list', { name: 'Word matching' }).getByRole('listitem');
    await expect(words).toHaveCount(5);
    await expect(words.last()).toHaveText(/^\s*waiting\s*heard\s*wait in\s*$/);
    await expect(words.last().locator('[data-letters="wrong"]')).toHaveText(['g']);
    await expect(page.locator('.spoken-phrase [data-letters="wrong"]')).toHaveText(['g']);
  } finally {
    server.close();
  }
});

test.describe('touch devices', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('waits for microphone samples before prompting the learner on mobile', async ({ page }) => {
    const { server, origin } = await startServer({ heard: 'THE MORNINGBRAIN IS WAITING' });

    try {
      await replaceMicrophone(page, true);
      await openPractice(page, origin);
      const status = page.getByRole('status');
      const ok = page.getByRole('button', { name: 'OK' });
      await page.getByRole('button', { name: 'Listen and repeat' }).click();

      await expect.poll(() => readLog(page, (log) => log.openTracks())).toBe(1);
      await expect(status).toHaveText('Wait for the microphone to be ready…');
      await expect(ok).toBeDisabled();
      const [position] = await readLog(page, (log) => log.positions);
      expect(position).toBeGreaterThanOrEqual(1.2);
      expect(position).toBeLessThan(1.35);
      await expect(page.getByRole('alert')).toHaveText('The microphone did not start. Try again.', {
        timeout: 8_000,
      });
      expect(await readLog(page, (log) => log.openTracks())).toBe(0);

      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(status).toHaveText('Wait for the microphone to be ready…');
      await readLog(page, (log) => log.releaseSamples());
      await expect(status).toHaveText(/^Your turn/);
      await expect(ok).toBeEnabled();
      await ok.click();

      await expect(page.getByText('4 of 5 words matched')).toBeVisible();
      const words = page.getByRole('list', { name: 'Word matching' }).getByRole('listitem');
      await expect(words).toHaveText([
        /The\s*matched/,
        /morning\s*matched/,
        /train\s*heard\s*brain/,
        /is\s*matched/,
        /waiting\s*matched/,
      ]);
    } finally {
      server.close();
    }
  });
});

test('marks the current phrase in the subtitles and opens practice at any line', async ({
  page,
}) => {
  const { server, origin } = await startServer({ heard: '' });

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect.poll(() => readStoredCue(page)).toBe('2');
    await page.getByRole('link', { name: 'Back to song' }).click();

    const lines = page.getByRole('list', { name: 'Phrases' }).getByRole('link');
    const summary = page.getByText('Subtitles');
    await expect(page.getByText('Stopped at phrase 2 of 2')).toBeVisible();
    await expect(page.locator('audio')).toHaveCount(0);
    await expect(lines).toHaveCount(2);
    await expect(page.locator('[aria-current="true"]')).toContainText(
      'We have time to find a seat.',
    );

    await summary.click();
    await expect(lines).toHaveCount(0);

    await summary.focus();
    await page.keyboard.press('Enter');
    await lines.first().click();
    await expect(page.getByRole('heading', { name: 'Phrase 1 of 2' })).toBeVisible();
    await expect(page.getByText('The morning train is waiting.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Listen and repeat' })).toBeEnabled();

    await page.getByRole('button', { name: 'Skip' }).click();
    await expect.poll(() => readStoredCue(page)).toBe('2');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
  } finally {
    server.close();
  }
});

test('can retry speech recognition when opening a scored phrase from Downloads', async ({
  page,
}) => {
  let finishPreparation: (ready: boolean) => void = (): void => undefined;
  const preparation = new Promise<boolean>((resolve) => {
    finishPreparation = resolve;
  });
  const speech: SpokenText = { heard: 'THE MORNING TRAIN' };
  const { server, origin } = await startServer(speech);

  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await replaceMicrophone(page);
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await page.getByRole('button', { name: 'OK' }).click();
    const score = page.getByText('3 of 5 words matched');
    await expect(score).toBeVisible();

    speech.prepare = (): Promise<boolean> => preparation;
    await page.getByRole('link', { name: 'Downloads', exact: true }).click();
    await page.getByRole('link', { name: /Morning Train/ }).click();
    const lines = page.getByRole('list', { name: 'Phrases' });
    await lines.getByRole('link', { name: /The morning train is waiting/ }).click();
    await expect(score).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Getting speech recognition ready…');
    const replay = page.getByRole('button', { name: 'Replay phrase' });
    await expect(replay).toBeDisabled();

    finishPreparation(false);
    await expect(page.getByRole('alert')).toContainText('Speech recognition could not be loaded');
    speech.prepare = undefined;
    await page.getByRole('button', { name: 'Load speech recognition' }).click();
    await expect(replay).toBeEnabled();
    await expect(score).toBeVisible();
    await replay.click();
    await expect(page.getByRole('button', { name: 'OK' })).toBeEnabled();
  } finally {
    finishPreparation(false);
    server.close();
  }
});

test('sings along, highlights the words, and shows word statistics', async ({ page }) => {
  const speech = { heard: 'THE MORNING' };
  const { server, origin } = await startServer(speech);

  try {
    await replaceMicrophone(page);
    await openKaraoke(page, origin);
    const active = page.locator('[aria-current="true"]');
    const highlighted = page.locator('.spoken-phrase-matched');
    const controls = page.getByRole('group', { name: 'Karaoke controls' });

    await page.getByRole('button', { name: 'Start singing' }).click();
    await expect(active).toHaveText('The morning train is waiting.');
    await expect(highlighted).toHaveText(['The', 'morning']);
    expect(await readLog(page, (log) => log.openTracks())).toBe(1);

    await controls.getByRole('button', { name: 'Pause' }).click();
    await expect.poll(() => readLog(page, (log) => log.openTracks())).toBe(0);
    const pausedAt = await readPlayerPosition(page);
    expect(pausedAt).toBeGreaterThan(0);
    await controls.getByRole('button', { name: 'Continue' }).click();
    await expect.poll(() => readPlayerPosition(page)).toBeGreaterThan(pausedAt);

    await expect(active).toHaveText('We have time to find a seat.');
    speech.heard = 'WE HAVE TIME TO FIND';
    await expect(page.getByRole('heading', { name: 'Your result' })).toBeFocused();
    await expect(page.getByText('58%')).toBeVisible();
    await expect(page.getByText('7 of 12 words matched')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Words to practice' })).toContainText(
      /seat\s*0 of 1/,
    );
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);

    const lines = page.getByRole('list', { name: 'Lines' }).getByRole('link');
    await expect(lines).toHaveText([/waiting\.\s*2 of 5/, /seat\.\s*5 of 7/]);
    await lines.nth(1).click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
  } finally {
    server.close();
  }
});

test('moves the karaoke song and counts only the lines sung after a jump', async ({ page }) => {
  const speech = { heard: 'WE HAVE TIME TO FIND' };
  const { server, origin } = await startServer(speech);

  try {
    await replaceMicrophone(page);
    await openKaraoke(page, origin);
    const position = page.getByRole('slider', { name: 'Song position' });
    const active = page.locator('[aria-current="true"]');
    await page.getByRole('button', { name: 'Start singing' }).click();
    await position.fill('2800');
    expect(await readPlayerPosition(page)).toBeGreaterThan(2.7);
    await expect(active).toHaveText('We have time to find a seat.');
    await expect(page.getByText('5 of 7 words matched')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Lines' }).getByRole('link')).toHaveCount(1);
  } finally {
    server.close();
  }
});

test('replaces the result of a karaoke line after a jump back', async ({ page }) => {
  const speech = { heard: 'THE MORNING' };
  const { server, origin } = await startServer(speech);

  try {
    await replaceMicrophone(page);
    await openKaraoke(page, origin);
    const position = page.getByRole('slider', { name: 'Song position' });
    const highlighted = page.locator('.spoken-phrase-matched');
    await page.getByRole('button', { name: 'Start singing' }).click();
    await expect.poll(() => readPlayerPosition(page)).toBeGreaterThan(1.9);
    await expect(highlighted).toHaveCount(2);
    await page.getByRole('button', { name: 'Pause' }).click();

    speech.heard = 'THE MORNING TRAIN IS WAITING';
    await position.focus();
    await page.keyboard.press('ArrowLeft');
    expect(await readPlayerPosition(page)).toBe(0);
    await expect(position).toHaveAttribute('aria-valuetext', '0:00 of 0:06');
    // The shortcut still works when the focus is on the position bar.
    await page.keyboard.press('Space');
    await expect.poll(() => readPlayerPosition(page)).toBeGreaterThan(1.2);
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByText('5 of 5 words matched')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Lines' }).getByRole('link')).toHaveCount(1);
  } finally {
    server.close();
  }
});

test('finishes karaoke early and counts only the lines that ended', async ({ page }) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN IS WAITING' });

  try {
    await replaceMicrophone(page);
    await openKaraoke(page, origin);
    await page.getByRole('button', { name: 'Start singing' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByRole('alert')).toHaveText('Sing at least one line to see a result.');

    await page.getByRole('button', { name: 'Start singing' }).click();
    await expect.poll(() => readPlayerPosition(page)).toBeGreaterThan(1.2);
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByText('5 of 5 words matched')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Lines' }).getByRole('link')).toHaveCount(1);

    await page.getByRole('button', { name: 'Sing again' }).click();
    await expect(page.locator('[aria-current="true"]')).toHaveText('The morning train is waiting.');
  } finally {
    server.close();
  }
});

test('finishes after the learner stops speaking and closes the microphone on leaving', async ({
  page,
}) => {
  const { server, origin } = await startServer({ heard: 'THE MORNING TRAIN IS WAITING' });

  try {
    await replaceMicrophone(page);
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(page.getByRole('button', { name: 'OK' })).toBeEnabled();
    await page.waitForTimeout(700);
    await readLog(page, (log) => log.setLevel(0));
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();

    await readLog(page, (log) => log.setLevel(0.3));
    await expect(page.getByRole('button', { name: 'OK' })).toBeEnabled();
    expect(await readLog(page, (log) => log.openTracks())).toBe(1);
    await page.getByRole('link', { name: 'Back to song' }).click();
    await expect(page.getByRole('heading', { name: 'Song details' })).toBeVisible();
    expect(await readLog(page, (log) => log.openTracks())).toBe(0);
  } finally {
    server.close();
  }
});

test('explains a blocked microphone and allows another try', async ({ page }) => {
  const { server, origin } = await startServer({ heard: '' });

  try {
    await page.addInitScript((): void => {
      MediaDevices.prototype.getUserMedia = (): Promise<never> =>
        Promise.reject(new DOMException('Denied', 'NotAllowedError'));
    });
    await openPractice(page, origin);
    await page.getByRole('button', { name: 'Listen and repeat' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Allow microphone access in your browser, then try again.',
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  } finally {
    server.close();
  }
});
