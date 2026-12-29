import { test, expect } from '@playwright/test';

test('imports timestamped lines and keeps recording disabled until the test is ready', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/lab');
  await expect(page.getByRole('heading', { name: 'Audio practice lab' })).toBeVisible();
  await page.getByLabel('Timed subtitles (.lrc)').setInputFiles({
    name: 'example.lrc',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '[00:01.25] Practice this phrase, then listen to the recording and repeat the entire line.\n[00:04.00]',
    ),
  });
  await expect(page.getByRole('combobox', { name: 'Subtitle cue' })).toHaveText(
    '0:01.25 · Practice this phrase, then listen to the recording and repeat the entire line.',
  );
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('button', { name: 'Record mic only' })).toBeDisabled();
});

test('filters the catalog and returns from details with the same filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Find a song' })).toBeVisible();
  await page.getByLabel('Search title or artist').fill('Mira');
  await page.getByLabel('Genre').selectOption('indie-folk');
  await page.getByLabel('Album').selectOption('Open Roads');
  await expect(page.getByRole('link', { name: /Morning Train/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Paper Skies/ })).toHaveCount(0);
  await page.getByRole('link', { name: /Morning Train/ }).click();
  await expect(page.getByRole('heading', { name: 'Song details' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Morning Train' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to catalog' }).click();
  await expect(page.getByLabel('Search title or artist')).toHaveValue('Mira');
  await expect(page.getByLabel('Genre')).toHaveValue('indie-folk');
  await expect(page.getByLabel('Album')).toHaveValue('Open Roads');
  await expect(page.getByRole('button', { name: 'Downloads' })).toBeDisabled();
  await page.getByLabel('Search title or artist').fill('missing title');
  await expect(page.getByText('No songs match your search.')).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page.getByRole('link', { name: /Paper Skies/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
