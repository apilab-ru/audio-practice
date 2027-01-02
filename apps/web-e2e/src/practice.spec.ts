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
    self.postMessage({ type: 'ready', bytes: 1 });
  } else {
    const response = await fetch('/test/transcript');
    self.postMessage({ type: 'result', text: await response.text() });
  }
};`;

interface MicrophoneLog {
  playerWasPaused: boolean[];
  positions: number[];
  closedAt: number;
  playedAt: number;
  openTracks: () => number;
  suspendAudio: () => Promise<void>;
  endTrack: () => void;
  setLevel: (level: number) => void;
}

interface SpokenText {
  heard: string;
}

type WordClips = Record<string, (string | null)[]>;

/** Serve the production app, one lesson, and the predictable recognizer. */
async function startServer(
  speech: SpokenText,
  wordClips: WordClips = {},
): Promise<{ server: Server; origin: string }> {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path === '/api/songs/practice-example') {
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ ...lesson, wordClips }));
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
async function replaceMicrophone(page: Page): Promise<void> {
  await page.addInitScript((): void => {
    const tracks: MediaStreamTrack[] = [];
    let level = 0.3;
    let gain: GainNode | undefined;
    let appAudio: BaseAudioContext | undefined;
    const log: MicrophoneLog = {
      playerWasPaused: [],
      positions: [],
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
    };
    Object.assign(window, { microphoneLog: log });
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
      }
    };
    // WebKit can drop a function that is set on navigator.mediaDevices itself.
    MediaDevices.prototype.getUserMedia = async (): Promise<MediaStream> => {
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
  });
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
    expect(stoppedAt).toBeGreaterThan(1.3);
    expect(stoppedAt).toBeLessThan(1.9);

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
    expect(position).toBeGreaterThan(4.3);
    expect(position).toBeLessThan(4.9);
    await expect.poll(() => readStoredCue(page)).toBe('2');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Listen and repeat' })).toBeEnabled();

    speech.heard = 'THE MORNING TRAIN IS WAITING';
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await ok.click();
    await expect(page.getByRole('heading', { name: 'Phrase 2 of 2' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Listen…');
    await expect
      .poll(() => readLog(page, (log) => log.playedAt - log.closedAt))
      .toBeGreaterThan(950);
    await expect(ok).toBeEnabled();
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
      .toBeGreaterThan(950);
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
  const { server, origin } = await startServer(speech, { '1': [...clips, null] });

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
