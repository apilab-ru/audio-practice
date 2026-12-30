import { expect, test } from '@playwright/test';

const songs = [
  {
    songId: 'demo-morning-train',
    title: 'Morning Train',
    artist: 'Mira Lane',
    album: 'Open Roads',
    genres: [{ key: 'folk', label: 'Folk' }],
    durationMs: 6000,
    coverUrl: null,
  },
  {
    songId: 'demo-paper-skies',
    title: 'Paper Skies',
    artist: 'North Window',
    album: null,
    genres: [{ key: 'pop', label: 'Pop' }],
    durationMs: 6000,
    coverUrl: null,
  },
];

test('filters API results and returns from details with the same filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/songs?**', async (route): Promise<void> => {
    const params = new URL(route.request().url()).searchParams;
    const term = params.get('q')?.toLowerCase() ?? '';
    const results = songs.filter(
      (song) =>
        (song.title.toLowerCase().includes(term) || song.artist.toLowerCase().includes(term)) &&
        (!params.has('album') || params.get('album') === song.album) &&
        (!params.has('genre') || song.genres.some(({ key }) => key === params.get('genre'))),
    );
    await route.fulfill({ json: results });
  });
  await page.route(
    '**/api/songs/demo-morning-train',
    (route): Promise<void> =>
      route.fulfill({
        json: {
          ...songs[0],
          media: {
            kind: 'audio',
            contentType: 'audio/mpeg',
            url: '/songs/demo-morning-train/media/',
          },
          cues: [{ id: '1', startMs: 0, endMs: 6000, text: 'The morning train is waiting.' }],
        },
      }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Find a song' })).toBeVisible();
  await page.getByLabel('Search title or artist').fill('Mira');
  await page.getByLabel('Genre').selectOption('folk');
  await page.getByLabel('Album').selectOption('Open Roads');
  await expect(page.getByRole('link', { name: /Morning Train/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Paper Skies/ })).toHaveCount(0);
  await page.getByRole('link', { name: /Morning Train/ }).click();
  await expect(page.getByRole('heading', { name: 'Morning Train' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download for offline' })).toBeEnabled();
  await page.getByRole('link', { name: 'Back to catalog' }).click();
  await expect(page.getByLabel('Search title or artist')).toHaveValue('Mira');
  await expect(page.getByLabel('Genre')).toHaveValue('folk');
  await expect(page.getByLabel('Album')).toHaveValue('Open Roads');
  await expect(page.getByRole('link', { name: 'Downloads' })).toBeVisible();
  await page.getByLabel('Search title or artist').fill('missing title');
  await expect(page.getByText('No songs match your search.')).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page.getByRole('link', { name: /Paper Skies/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('retries a catalog request after a load failure', async ({ page }) => {
  await page.route('**/api/songs?**', (route): Promise<void> => route.fulfill({ json: songs }));
  await page.route('**/api/songs?**', (route): Promise<void> => route.fulfill({ status: 503 }), {
    times: 1,
  });

  await page.goto('/');
  await expect(page.getByRole('alert')).toHaveText('The catalog is unavailable.');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('link', { name: /Morning Train/ })).toBeVisible();
});
