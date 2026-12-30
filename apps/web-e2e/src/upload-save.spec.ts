import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { workspaceRoot } from '@nx/devkit';

const songId = 'uploaded-song';
const lesson = {
  songId,
  title: 'Morning Train',
  artist: 'Audio Practice',
  album: null,
  genres: [],
  durationMs: 6000,
  coverUrl: null,
  media: { kind: 'audio', contentType: 'audio/mpeg', url: `/songs/${songId}/media/` },
  cues: [{ id: '1', startMs: 0, endMs: 3000, text: 'Practice this phrase.' }],
};

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

interface UploadState {
  status: string;
  mediaRequests: number;
}

/** Serve the production app and one upload with the current status. */
async function startServer(state: UploadState): Promise<{ server: Server; origin: string }> {
  const audio = await readFile(join(workspaceRoot, 'apps/api/demo/morning-train.mp3'));
  const server = createServer(async (request, response): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    const send = (body: unknown): void => {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    const upload = {
      uploadId: 'example',
      status: state.status,
      subtitleDraftStatus: 'unavailable',
      metadata: { title: lesson.title, artist: lesson.artist, album: null, versionLabel: null },
      error: null,
      songId: state.status === 'published' ? songId : null,
      durationMs: 6000,
      enrichment: null,
    };

    if (path === '/api/auth/me') {
      send({ userId: 'example-user' });
    } else if (path === '/api/uploads' && request.method === 'POST') {
      request.resume();
      await once(request, 'end');
      state.status = 'queued';
      send({ uploadId: 'example', status: 'queued' });
    } else if (path === '/api/uploads') {
      send(state.status ? [upload] : []);
    } else if (path === '/api/uploads/example') {
      send(upload);
    } else if (path === `/api/songs/${songId}`) {
      send(lesson);
    } else if (path === `/api/songs/${songId}/media/`) {
      state.mediaRequests++;
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(audio);
    } else {
      const asset = path === '/' ? '/index.html' : path;

      try {
        const data = await readFile(join(workspaceRoot, 'apps/web/dist', asset));
        response.writeHead(200, { 'Content-Type': contentTypes[extname(asset)] }).end(data);
      } catch {
        response.writeHead(404).end();
      }
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** Upload a recording and wait until the server has queued it. */
async function uploadRecording(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/#/uploads`);
  await page.getByLabel('Audio file').setInputFiles({
    name: 'recording.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('test audio'),
  });
  await page.getByRole('button', { name: 'Upload recording' }).click();
  await expect(page.getByText('Waiting in the processing queue…')).toBeVisible();
}

test('saves an upload on the device when it is published', async ({ page }) => {
  const state = { status: '', mediaRequests: 0 };
  const { server, origin } = await startServer(state);

  try {
    await uploadRecording(page, origin);
    state.status = 'published';
    await page.getByRole('link', { name: 'Open catalog entry' }).click();
    await expect(page.getByText('Ready offline')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Shadow and Repeat' })).toBeVisible();
    expect(state.mediaRequests).toBe(1);

    await page.getByRole('button', { name: 'Remove download' }).click();
    await expect(page.getByRole('button', { name: 'Download for offline' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Download for offline' })).toBeEnabled();
    expect(state.mediaRequests).toBe(1);
  } finally {
    server.close();
  }
});

test('saves an upload that was published after leaving the upload screen', async ({ page }) => {
  const state = { status: '', mediaRequests: 0 };
  const { server, origin } = await startServer(state);

  try {
    await uploadRecording(page, origin);
    await page.goto('about:blank');
    state.status = 'published';
    await page.goto(`${origin}/#/songs/${songId}`);
    await expect(page.getByText('Ready offline')).toBeVisible();
    expect(state.mediaRequests).toBe(1);
  } finally {
    server.close();
  }
});
