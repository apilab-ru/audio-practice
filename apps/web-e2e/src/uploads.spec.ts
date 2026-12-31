import { expect, test } from '@playwright/test';
import { workspaceRoot } from '@nx/devkit';
import { join } from 'node:path';

// The service worker would send requests past the mocked API.
test.use({ serviceWorkers: 'block' });

const uploadPath = '/api/uploads/example';
const draft = {
  uploadId: 'example',
  metadata: { title: 'Morning Train', artist: '', album: null, versionLabel: null },
  status: 'needs_metadata',
  songId: null,
  error: null,
};

test('recovers from an invalid SRT and withdraws the published recording', async ({ page }) => {
  type Upload = Omit<typeof draft, 'songId'> & { songId: string | null };
  let current: Upload | undefined;

  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(
    '**/api/auth/me',
    (route): Promise<void> => route.fulfill({ json: { userId: 'example-user' } }),
  );
  await page.route('**/api/uploads', async (route): Promise<void> => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: current ? [current] : [] });

      return;
    }

    current = draft;
    await route.fulfill({ status: 201, json: { uploadId: draft.uploadId, status: 'queued' } });
  });
  await page.route(
    `**${uploadPath}/cover?*`,
    (route): Promise<void> =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
      }),
  );
  await page.route(`**${uploadPath}`, async (route): Promise<void> => {
    if (current && route.request().method() === 'DELETE') {
      current = { ...current, status: 'withdrawn', songId: null };
    }

    await route.fulfill({ json: current });
  });
  await page.route(`**${uploadPath}/metadata`, async (route): Promise<void> => {
    current = { ...draft, status: 'needs_subtitles', metadata: route.request().postDataJSON() };
    await route.fulfill({ json: current });
  });
  await page.route(`**${uploadPath}/subtitles`, async (route): Promise<void> => {
    if (route.request().postData()?.includes('invalid.srt')) {
      await route.fulfill({
        status: 400,
        json: { detail: { cueNumber: 3, message: 'Set the cue times within the recording.' } },
      });

      return;
    }

    current = { ...draft, status: 'published', songId: 'morning-train' };
    await route.fulfill({ json: current });
  });

  await page.goto('/#/uploads');
  await page.getByLabel('Audio file').setInputFiles({
    name: 'recording.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('test audio'),
  });
  await expect(page.getByRole('checkbox', { name: /I have permission/ })).toBeChecked();
  await page.getByRole('button', { name: 'Upload recording' }).click();
  await expect(page.locator('.upload-cover img')).toHaveAttribute('src', /\/example\/cover\?/);
  await page.getByRole('textbox', { name: 'Artist' }).fill('Audio Practice');
  await expect(page.getByRole('textbox', { name: 'Version' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save details' }).click();

  await page.reload();
  await page.getByLabel('SRT file').setInputFiles({
    name: 'invalid.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from('3\n00:00:00,000 --> 00:00:09,000\nPractice this line.'),
  });
  await page.getByRole('button', { name: 'Submit subtitles' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Cue 3. Set the cue times within the recording.',
  );
  await page.getByLabel('SRT file').setInputFiles({
    name: 'valid.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from('1\n00:00:00,000 --> 00:00:02,000\nPractice this line.'),
  });
  await page.getByRole('button', { name: 'Submit subtitles' }).click();
  await expect(page.getByRole('link', { name: 'Open catalog entry' })).toHaveAttribute(
    'href',
    '#/songs/morning-train',
  );

  await page.getByRole('button', { name: 'Upload another recording' }).click();
  await expect(page.getByLabel('Audio file')).toBeVisible();
  await page.getByRole('button', { name: 'Morning Train' }).click();
  await page.getByRole('button', { name: 'Withdraw recording' }).click();
  await expect(page.getByRole('status')).toHaveText('This recording is no longer public.');
  await expect(page.getByRole('link', { name: 'Open catalog entry' })).toHaveCount(0);

  await page.route(`**${uploadPath}/record`, async (route): Promise<void> => {
    expect(route.request().method()).toBe('DELETE');
    current = undefined;
    await route.fulfill({ status: 204 });
  });
  page.once('dialog', (dialog): Promise<void> => dialog.accept());
  await page.getByRole('button', { name: 'Delete recording' }).click();
  await expect(page.getByLabel('Audio file')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Morning Train' })).toHaveCount(0);
});

test('edits song details again and shows the release information', async ({ page }) => {
  const details = { title: 'Morning Train', artist: 'Audio Practice', album: 'Green Album 2024' };
  let current: object = {
    ...draft,
    status: 'needs_subtitles',
    metadata: { ...details, versionLabel: null },
    enrichment: null,
  };
  await page.addInitScript((): void => {
    localStorage.setItem('audio-practice:upload:example-user', 'example');
  });
  await page.route(
    '**/api/auth/me',
    (route): Promise<void> => route.fulfill({ json: { userId: 'example-user' } }),
  );
  await page.route('**/api/uploads', (route): Promise<void> => route.fulfill({ json: [current] }));
  await page.route(`**${uploadPath}/cover?*`, (route): Promise<void> => {
    return route.fulfill({ status: 404 });
  });
  await page.route(`**${uploadPath}`, (route): Promise<void> => route.fulfill({ json: current }));
  await page.route(`**${uploadPath}/metadata`, async (route): Promise<void> => {
    expect(route.request().postDataJSON()).toEqual({ ...details, album: '' });
    const waiting = { ...current, metadata: { ...details, album: null, versionLabel: null } };
    current = {
      ...waiting,
      enrichment: {
        releaseId: 7,
        sourceUrl: 'https://www.discogs.com/release/7',
        fetchedAt: '2026-01-01T00:00:00Z',
        expiresAt: '2026-01-01T05:00:00Z',
        album: 'On the Move',
        genres: ['Folk'],
        styles: ['Contemporary'],
        year: 2024,
      },
    };
    await route.fulfill({ json: { ...waiting, status: 'queued' } });
  });

  await page.goto('/#/uploads');
  await expect(page.getByRole('heading', { name: 'Morning Train' })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: 'Audio Practice' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit song details' }).click();
  await page.getByRole('button', { name: 'Keep current details' }).click();
  await expect(page.getByLabel('SRT file')).toBeVisible();

  await page.getByRole('button', { name: 'Edit song details' }).click();
  await page.getByRole('textbox', { name: 'Album' }).fill('');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByRole('status')).toHaveText('Waiting in the processing queue…');
  await expect(page.getByLabel('SRT file')).toBeVisible();

  const release = page.getByRole('region', { name: 'Release information' });
  await expect(release).toContainText('Folk, Contemporary');
  await expect(release.getByRole('link', { name: 'Data provided by Discogs' })).toHaveAttribute(
    'href',
    'https://www.discogs.com/release/7',
  );
});

test('requires sign-in before displaying the audio form', async ({ page }) => {
  await page.route('**/api/auth/me', (route): Promise<void> => route.fulfill({ status: 401 }));
  await page.goto('/#/uploads');
  await expect(page.getByRole('heading', { name: 'Sign in to upload' })).toBeVisible();
  await expect(page.getByLabel('Audio file')).toHaveCount(0);
});

test('shows when a recording waits in the queue and when processing starts', async ({ page }) => {
  let status = 'queued';
  await page.addInitScript((): void => {
    localStorage.setItem('audio-practice:upload:example-user', 'example');
  });
  await page.route(
    '**/api/auth/me',
    (route): Promise<void> => route.fulfill({ json: { userId: 'example-user' } }),
  );
  await page.route(
    '**/api/uploads',
    (route): Promise<void> => route.fulfill({ json: [{ ...draft, status }] }),
  );
  await page.route(
    `**${uploadPath}`,
    (route): Promise<void> => route.fulfill({ json: { ...draft, status } }),
  );

  await page.goto('/#/uploads');
  // The page shows two loading states while the recordings load.
  await expect(
    page.getByRole('status').filter({ hasText: 'Waiting in the processing queue…' }),
  ).toBeVisible();

  status = 'processing';
  await expect(page.getByRole('status')).toHaveText('Checking audio and preparing subtitles…');

  status = 'needs_metadata';
  await expect(page.getByRole('button', { name: 'Save details' })).toBeVisible();
});

test('generates a private SRT draft, then submits the edited text', async ({ page }) => {
  let current = {
    ...draft,
    durationMs: 2000,
    status: 'needs_subtitles',
    subtitleDraftStatus: 'available',
  };
  const generated = '1\n00:00:00,000 --> 00:00:01,200\nDraft line.\n';
  await page.addInitScript((): void => {
    localStorage.setItem('audio-practice:upload:example-user', 'example');
  });
  await page.route(
    '**/api/auth/me',
    (route): Promise<void> => route.fulfill({ json: { userId: 'example-user' } }),
  );
  await page.route('**/api/uploads', (route): Promise<void> => route.fulfill({ json: [current] }));
  await page.route(`**${uploadPath}`, (route): Promise<void> => route.fulfill({ json: current }));
  await page.route(
    `**${uploadPath}/draft-audio`,
    (route): Promise<void> =>
      route.fulfill({
        path: join(workspaceRoot, 'apps/api/demo/morning-train.mp3'),
        contentType: 'audio/mpeg',
      }),
  );
  await page.route(
    '**/zipformer-recognizer.js',
    (route): Promise<void> =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `self.onmessage = ({ data }) => self.postMessage(data.type === 'prepare'
        ? { type: 'ready', bytes: 1 }
        : { type: 'result', text: 'Draft line.', tokens: [' Draft', ' line.'], timestamps: [0, 0.8] });`,
      }),
  );
  await page.route(`**${uploadPath}/subtitle-draft`, async (route): Promise<void> => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        contentType: 'application/x-subrip',
        body: generated,
      });

      return;
    }

    expect(route.request().method()).toBe('PUT');
    expect(route.request().postData()).toContain(generated);
    current = { ...current, subtitleDraftStatus: 'ready' };
    await route.fulfill({ json: current });
  });

  await page.goto('/#/uploads');
  await page.getByRole('button', { name: 'Generate subtitle draft' }).click();
  const link = page.getByRole('link', { name: 'Download draft SRT' });
  await expect(link).toHaveAttribute('href', `${uploadPath}/subtitle-draft`);
  await expect(link).toHaveAttribute('download', 'subtitle-draft.srt');

  const editor = page.getByRole('textbox', { name: 'Subtitle draft' });
  await expect(editor).toHaveValue(/Draft line\./);

  let attempts = 0;
  let submitted = '';
  await page.route(`**${uploadPath}/subtitles`, async (route): Promise<void> => {
    submitted = route.request().postData() ?? '';

    attempts += 1;

    if (attempts === 1) {
      await route.fulfill({ status: 400, json: { detail: 'Check the cue times.' } });

      return;
    }

    current = { ...current, status: 'published' };
    await route.fulfill({ json: current });
  });
  await editor.fill('Broken line.');
  await page.getByRole('button', { name: 'Submit draft' }).click();
  await expect(page.getByRole('alert')).toHaveText('Check the cue times.');
  await expect(editor).toHaveValue('Broken line.');

  await editor.fill('1\n00:00:00,000 --> 00:00:02,000\nReviewed line.');
  await page.getByRole('button', { name: 'Submit draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Published in the catalog');

  expect(submitted).toContain('Reviewed line.');
});
