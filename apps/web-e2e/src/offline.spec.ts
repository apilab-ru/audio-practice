import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { workspaceRoot } from '@nx/devkit';
import { speechModelFiles } from './speech-model-fixture';

const lesson = {
  songId: 'offline-example',
  title: 'Offline recording',
  artist: 'Audio Practice',
  album: null,
  genres: [],
  durationMs: 6000,
  coverUrl: '/songs/offline-example/cover/',
  media: { kind: 'audio', contentType: 'audio/mpeg', url: '/songs/offline-example/media/' },
  cues: [{ id: '1', startMs: 0, endMs: 3000, text: 'Practice this phrase.' }],
};

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

test.use({ viewport: { width: 390, height: 844 } });

/** Serve built app assets so the offline reload exercises the production shell. */
async function serveAsset(path: string, response: ServerResponse): Promise<void> {
  const asset = path === '/' ? '/index.html' : path;

  try {
    const data = await readFile(join(workspaceRoot, 'apps/web/dist', asset));
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(asset)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
}

test('prepares both practice modes before the first offline session', async ({ context, page }) => {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  let requests = 0;
  const requestedModelFiles: string[] = [];
  let finishModelDownload: () => void = () => undefined;
  const modelMayFinish = new Promise<void>((resolve) => {
    finishModelDownload = resolve;
  });
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path === '/speech-recognizer.js') {
      response
        .writeHead(200, { 'Content-Type': 'text/javascript' })
        .end("self.onmessage = () => self.postMessage({ type: 'ready', bytes: 1 });");

      return;
    }

    if (Object.hasOwn(speechModelFiles, path)) {
      requestedModelFiles.push(path);
      await modelMayFinish;
      response
        .writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' })
        .end(speechModelFiles[path]);

      return;
    }

    if (path === '/api/songs/offline-example') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(lesson));

      return;
    }

    if (path === '/api/songs/offline-example/media/') {
      requests++;

      if (requests === 1) {
        response.writeHead(503).end();

        return;
      }

      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);

      return;
    }

    if (path === '/api/songs/offline-example/cover/') {
      void serveAsset('/pwa-icons/icon-192.png', response);

      return;
    }

    void serveAsset(path, response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    await page.goto(`${origin}/#/songs/offline-example`);
    await expect
      .poll(() => [...requestedModelFiles].sort())
      .toEqual(Object.keys(speechModelFiles).sort());
    await page.getByRole('button', { name: 'Download for offline' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Could not download the recording. Try again.',
    );
    await expect(page.getByText('Ready offline')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry download' }).click();
    await expect.poll(() => requests).toBe(2);
    await expect(page.getByRole('status')).toHaveText('Updating offline download…');
    finishModelDownload();
    await expect(page.getByRole('status')).toHaveText('Ready offline');

    await page.close();
    await context.setOffline(true);
    const reopened = await context.newPage();
    await reopened.goto(`${origin}/#/downloads`);
    await expect
      .poll(() =>
        reopened
          .locator('.song-cover img')
          .first()
          .evaluate((image) => (image as HTMLImageElement).naturalWidth),
      )
      .toBe(192);
    await reopened.getByRole('link', { name: /Offline recording/ }).click();
    await reopened.getByRole('link', { name: 'Practice this phrase.' }).click();
    await expect(reopened.getByRole('button', { name: 'Listen and repeat' })).toBeEnabled();

    const player = reopened.locator('audio');
    await expect
      .poll(() => player.evaluate((audio) => (audio as HTMLAudioElement).duration))
      .toBeGreaterThan(4);
    await player.evaluate((audio): void => {
      (audio as HTMLAudioElement).currentTime = 3.5;
    });
    await expect
      .poll(() => player.evaluate((audio) => (audio as HTMLAudioElement).currentTime))
      .toBeCloseTo(3.5);
    await reopened.getByRole('link', { name: 'Back to song' }).click();
    await reopened.getByRole('link', { name: 'Karaoke' }).click();
    await expect(reopened.getByRole('button', { name: 'Start singing' })).toBeEnabled();
    await reopened.evaluate(async (): Promise<void> => {
      const audio = new AudioContext();
      try {
        await audio.audioWorklet.addModule('/speech-microphone.js');
        new AudioWorkletNode(audio, 'speech-microphone').disconnect();
      } finally {
        await audio.close();
      }
    });
    await reopened.evaluate(async (): Promise<void> => {
      const cache = await caches.open('audio-practice-lessons-v1');
      for (const entry of await cache.keys()) {
        if (new URL(entry.url).pathname.startsWith('/__offline/media/')) await cache.delete(entry);
      }
    });
    await reopened.getByRole('link', { name: 'Back to song' }).click();
    await reopened.getByRole('link', { name: 'Back to downloads' }).click();
    await expect(reopened.getByText('Download incomplete').first()).toBeVisible();
    await reopened.getByRole('link', { name: /Offline recording/ }).click();
    await expect(reopened.getByRole('button', { name: 'Retry download' })).toBeVisible();
    await reopened.getByRole('button', { name: 'Remove download' }).click();
    await expect(reopened.getByText('No lessons downloaded.')).toBeVisible();
    expect(requests).toBe(2);
    expect(requestedModelFiles).toHaveLength(Object.keys(speechModelFiles).length);
  } finally {
    finishModelDownload();
    await context.setOffline(false);
    server.close();
  }
});

test('never requests a cover for a song without one', async ({ page }) => {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  let coverRequests = 0;
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path === '/api/songs/offline-example') {
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ ...lesson, coverUrl: null }));

      return;
    }

    if (path === '/api/songs/offline-example/media/') {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);

      return;
    }

    if (path === '/api/songs/offline-example/cover/') coverRequests++;

    if (Object.hasOwn(speechModelFiles, path)) {
      response.writeHead(200).end(speechModelFiles[path]);

      return;
    }

    void serveAsset(path, response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    await page.goto(`${origin}/#/songs/offline-example`);
    await page.getByRole('button', { name: 'Download for offline' }).click();
    await expect(page.getByRole('status')).toHaveText('Ready offline');
    await page.goto(`${origin}/#/downloads`);
    await expect(page.getByRole('link', { name: /Offline recording/ })).toBeVisible();
    await expect(page.locator('.song-cover img')).toHaveCount(0);
    expect(coverRequests).toBe(0);
  } finally {
    server.close();
  }
});

test('shares word clips between lessons and adds them to a lesson saved earlier', async ({
  context,
  page,
}) => {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  const [practice, phrase, song] = ['a', 'b', 'c'].map((letter) => letter.repeat(32));
  const clipRequests: string[] = [];
  const wordClips: Record<string, Record<string, (string | null)[]>> = {
    'offline-example': {},
    'second-example': { '1': [practice, null, song] },
  };
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    const songId = path.match(/^\/api\/songs\/([^/]+)/)?.[1];

    if (path.startsWith('/api/word-clips/')) {
      clipRequests.push(path.split('/')[3]);
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end('clip');
    } else if (songId && path.endsWith('/media/')) {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);
    } else if (songId) {
      const detail = {
        ...lesson,
        songId,
        coverUrl: null,
        media: { ...lesson.media, url: `/songs/${songId}/media/` },
        wordClips: wordClips[songId],
      };
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(detail));
    } else if (Object.hasOwn(speechModelFiles, path)) {
      response.writeHead(200).end(speechModelFiles[path]);
    } else {
      void serveAsset(path, response);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    await page.goto(`${origin}/#/songs/offline-example`);
    await page.getByRole('button', { name: 'Download for offline' }).click();
    await expect(page.getByRole('status')).toHaveText('Ready offline');
    expect(clipRequests).toEqual([]);

    wordClips['offline-example'] = { '1': [practice, phrase, null] };
    await page.reload();
    await expect.poll(() => [...clipRequests].sort()).toEqual([practice, phrase]);

    await page.goto(`${origin}/#/songs/second-example`);
    await page.getByRole('button', { name: 'Download for offline' }).click();
    await expect(page.getByRole('status')).toHaveText('Ready offline');
    expect([...clipRequests].sort()).toEqual([practice, phrase, song]);

    await page.getByRole('button', { name: 'Remove download' }).click();
    await expect(page.getByRole('button', { name: 'Download for offline' })).toBeVisible();
    await context.setOffline(true);
    const statuses = await page.evaluate(
      (ids) => Promise.all(ids.map(async (id) => (await fetch(`/api/word-clips/${id}/`)).status)),
      [practice, phrase, song],
    );
    expect(statuses).toEqual([200, 200, 200]);
  } finally {
    await context.setOffline(false);
    server.close();
  }
});
