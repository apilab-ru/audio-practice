import { afterEach, expect, test, vi } from 'vitest';
import { listSavedLessons } from './offline-library';

afterEach((): void => {
  vi.unstubAllGlobals();
});

test('capitalizes the names of previously saved lessons', async () => {
  const saved = { lesson: { title: 'sun goes down', artist: 'the futureheads' }, ready: true };
  const active = {
    postMessage: (_: unknown, [port]: { postMessage: (message: unknown) => void }[]): void => {
      port.postMessage({ result: [saved] });
    },
  };
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async (): Promise<unknown> => ({ active }) },
  });

  const [item] = await listSavedLessons();

  expect(item.lesson).toEqual({ title: 'Sun goes down', artist: 'The futureheads' });
});
