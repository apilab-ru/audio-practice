import type { SavedLesson } from '../models/offline-lesson';

const OFFLINE_TIMEOUT_MS = 120_000;
const WORKER_START_TIMEOUT_MS = 15_000;
const runningSaves = new Map<string, Promise<SavedLesson>>();
let workerReady: Promise<ServiceWorker> | undefined;
let developmentModules: Promise<void> | undefined;

/** Register the service worker and wait until it can handle local downloads. */
function startOfflineLibrary(): Promise<ServiceWorker> {
  if (!('serviceWorker' in navigator)) {
    return Promise.reject(new Error('Offline downloads require HTTPS or localhost.'));
  }

  workerReady ??= navigator.serviceWorker
    .register('/offline-sw.js')
    .then(async (registration): Promise<ServiceWorker> => {
      if (registration.active) return registration.active;

      return new Promise<ServiceWorker>((resolve, reject) => {
        const timer = window.setTimeout((): void => {
          reject(
            new Error('Could not start offline storage. Check your connection and try again.'),
          );
        }, WORKER_START_TIMEOUT_MS);
        void navigator.serviceWorker.ready.then(({ active }): void => {
          window.clearTimeout(timer);

          if (active) {
            resolve(active);
          } else {
            reject(new Error('Offline storage is unavailable.'));
          }
        });
      });
    })
    .catch((problem: unknown): never => {
      workerReady = undefined;
      throw problem;
    });

  return workerReady.then((worker) => navigator.serviceWorker.controller ?? worker);
}

/** Find modules Vite loaded before the development page came under worker control. */
async function developmentShellUrls(): Promise<string[] | undefined> {
  if (!import.meta.env.DEV) return undefined;

  await developmentModules;

  return performance.getEntriesByType('resource').map(({ name }) => name);
}

/** Start preparing offline modes on entry, after a worker update, and on reconnect. */
export function prepareOfflineLibrary(loadDevelopmentRoutes?: () => Promise<void>): void {
  if (!('serviceWorker' in navigator)) return;

  if (loadDevelopmentRoutes) {
    performance.setResourceTimingBufferSize(1000);
    developmentModules = loadDevelopmentRoutes();
    void developmentModules.catch(() => undefined);
  }

  const prepare = async (): Promise<void> => {
    if (!navigator.onLine) return;

    try {
      const worker = await startOfflineLibrary();
      await send(worker, { action: 'prepare', shellUrls: await developmentShellUrls() });
    } catch {
      // A later connection or an explicit lesson save can retry the preparation.
    }
  };
  navigator.serviceWorker.addEventListener('controllerchange', (): void => void prepare());
  window.addEventListener('online', (): void => void prepare());
  void prepare();
}

/** Reuse an existing offline library or report that there have been no downloads. */
async function existingWorker(): Promise<ServiceWorker | undefined> {
  if (!('serviceWorker' in navigator)) return undefined;

  const registration = await navigator.serviceWorker.getRegistration();

  return registration?.active ?? undefined;
}

/** Send a storage request to the service worker and read its reply. */
function send<T>(
  worker: ServiceWorker,
  message: { action: string; id?: string; includeAudio?: boolean; shellUrls?: string[] },
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timer = window.setTimeout((): void => {
      port1.close();
      reject(new Error('The offline operation took too long. Try again.'));
    }, OFFLINE_TIMEOUT_MS);
    port1.onmessage = ({ data }): void => {
      window.clearTimeout(timer);
      port1.close();

      if (data.error) {
        reject(new Error(data.error));
      } else {
        resolve(data.result);
      }
    };
    worker.postMessage(message, [port2]);
  });
}

/** Uppercase the first letter of a name. */
function capitalizeFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Capitalize names in lessons saved with their original spelling. */
function withDisplayNames(saved: SavedLesson): SavedLesson {
  const { title, artist } = saved.lesson;

  return {
    ...saved,
    lesson: { ...saved.lesson, title: capitalizeFirst(title), artist: capitalizeFirst(artist) },
  };
}

/** List saved lessons and the availability of their local audio. */
export async function listSavedLessons(): Promise<SavedLesson[]> {
  const worker = await existingWorker();

  if (!worker) return [];

  const lessons = await send<SavedLesson[]>(worker, { action: 'list' });

  return lessons.map(withDisplayNames);
}

/** Open a saved lesson, including its audio Blob for local playback. */
export async function openSavedLesson(id: string): Promise<SavedLesson | undefined> {
  const worker = await existingWorker();

  if (!worker) return undefined;

  const saved = await send<SavedLesson | undefined>(worker, {
    action: 'open',
    id,
    includeAudio: true,
  });

  return saved && withDisplayNames(saved);
}

/** Store the lesson and return its saved metadata. */
async function storeLesson(id: string): Promise<SavedLesson> {
  void navigator.storage?.persist?.().catch(() => undefined);
  const worker = await startOfflineLibrary();
  const saved = await send<SavedLesson>(worker, {
    action: 'save-ready-lesson',
    id,
    shellUrls: await developmentShellUrls(),
  });

  return withDisplayNames(saved);
}

/** Find a save that has started in this page. */
export function findRunningSave(id: string): Promise<SavedLesson> | undefined {
  return runningSaves.get(id);
}

/** Store the full lesson on the device. A second request joins the running save. */
export function saveLesson(id: string): Promise<SavedLesson> {
  const running = findRunningSave(id);

  if (running) return running;

  const save = storeLesson(id).finally((): void => {
    runningSaves.delete(id);
  });
  runningSaves.set(id, save);

  return save;
}

/** Remove the saved recording and metadata for a lesson. */
export async function removeSavedLesson(id: string): Promise<void> {
  const worker = await existingWorker();

  if (worker) await send(worker, { action: 'remove', id });
}
