const SHELL_CACHE = 'audio-practice-shell-v1';
const RELEASE_ASSETS = [];
const SHELL_FILES = [
  '/',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/pwa-icons/icon-192.png',
  '/pwa-icons/icon-512.png',
  '/speech-recognizer.js',
  '/speech-microphone.js',
  ...RELEASE_ASSETS,
];
const MODEL_CACHE = 'audio-practice-model-tinyasr-7f2dcfcf';
const MODEL_FILES = [
  '/tinyasr-model/tinyasr.wasm',
  '/tinyasr-model/en-es-it-pt.tzf.gz',
  '/tinyasr-model/silero_vad.onnx.gz',
];
const LESSON_CACHE = 'audio-practice-lessons-v1';
// Lessons share these clips, so removing a lesson keeps them.
const WORD_CACHE = 'audio-practice-words-v1';
const WORD_CLIP_PATH = '/api/word-clips/';
const WORD_DOWNLOADS = 6;
const LESSON_PATH = '/__offline/lesson/';
const MEDIA_PATH = '/__offline/media/';
const COVER_ROUTE = /^\/api\/songs\/([^/]+)\/cover\/$/;
const changingLessons = new Set();
let modelDownload;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll(SHELL_FILES.map((path) => new Request(path, { cache: 'reload' }))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(activateShell());
});

/** Retire older app shells and take control of open pages. */
async function activateShell() {
  for (const name of await caches.keys()) {
    if (
      (name.startsWith('audio-practice-shell-') && name !== SHELL_CACHE) ||
      (name.startsWith('audio-practice-model-') && name !== MODEL_CACHE)
    ) {
      await caches.delete(name);
    }
  }
  await self.clients.claim();
}

/** Identify build assets and source modules served by Vite in development. */
function isShellAsset(path) {
  return (
    path.startsWith('/assets/') ||
    path.startsWith('/src/') ||
    path.startsWith('/node_modules/') ||
    path.startsWith('/@') ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.ico' ||
    path === '/favicon.svg' ||
    path.startsWith('/pwa-icons/')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(fetchCached(request, SHELL_CACHE, '/'));
  } else if (COVER_ROUTE.test(url.pathname)) {
    event.respondWith(fetchCover(request, url.pathname));
  } else if (url.pathname.startsWith(WORD_CLIP_PATH)) {
    event.respondWith(fetchCached(request, WORD_CACHE, url.pathname, true));
  } else if (MODEL_FILES.includes(url.pathname)) {
    event.respondWith(fetchCached(request, MODEL_CACHE, url.pathname, true));
  } else if (!RELEASE_ASSETS.length && url.pathname === '/speech-recognizer.js') {
    event.respondWith(fetchShell(request, request));
  } else if (SHELL_FILES.includes(url.pathname)) {
    event.respondWith(fetchCached(request, SHELL_CACHE, url.pathname, true));
  } else if (isShellAsset(url.pathname)) {
    event.respondWith(fetchShell(request, request));
  }
});

/** Serve installed assets or fall back to the network for an uncached request. */
async function fetchCached(request, cacheName, path, preferCache = false) {
  const cache = await caches.open(cacheName);
  const cached = () => cache.match(path, { ignoreVary: true });
  if (preferCache) {
    const response = await cached();
    if (response) return response;
  }

  try {
    return await fetch(request);
  } catch {
    return (await cached()) ?? Response.error();
  }
}

/** Keep covers of saved lessons current online and available offline. */
async function fetchCover(request, path) {
  const cache = await caches.open(LESSON_CACHE);
  try {
    const response = await fetch(request);
    if (!response.ok) return (await cache.match(path, { ignoreVary: true })) ?? response;

    if (await cache.match(LESSON_PATH + path.match(COVER_ROUTE)[1])) {
      await cache.put(path, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    return (await cache.match(path, { ignoreVary: true })) ?? Response.error();
  }
}

/** Store the optional cover without failing the lesson download. */
async function saveCover(cache, path) {
  try {
    const response = await fetch(path, { cache: 'no-store' });
    if (response.ok) await cache.put(path, response);
  } catch {
    // The lesson remains usable with a placeholder.
  }
}

/** Refresh shell resources online and open the cached copy offline. */
async function fetchShell(request, key) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      try {
        await cache.put(key, response.clone());
      } catch {
        // A cache quota error must not prevent online navigation.
      }
    }
    return response;
  } catch {
    return (await cache.match(key, { ignoreVary: true })) ?? Response.error();
  }
}

/** Warm modules that were loaded before Vite's first page was controlled. */
async function warmShell(urls = []) {
  const cache = await caches.open(SHELL_CACHE);
  const resources = urls.filter((value) => {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin && isShellAsset(url.pathname);
  });
  await cache.addAll([...new Set(resources)]);
}

/** Store missing recognizer files once for all lessons and modes. */
function warmModel() {
  modelDownload ??= downloadModel().finally(() => {
    modelDownload = undefined;
  });

  return modelDownload;
}

/** Keep successful files when a download is interrupted so a retry can resume. */
async function downloadModel() {
  const cache = await caches.open(MODEL_CACHE);
  const files = await Promise.allSettled(
    MODEL_FILES.map(async (path) => {
      if (await cache.match(path, { ignoreVary: true })) return;

      const response = await fetch(path, { cache: 'reload' });
      if (
        response.status !== 200 ||
        response.headers.get('content-type')?.startsWith('text/html')
      ) {
        throw new Error('The recognition file is unavailable.');
      }

      await cache.put(path, response);
    }),
  );
  if (files.some(({ status }) => status === 'rejected')) {
    throw new Error('Could not download speech recognition. Check your connection and try again.');
  }
}

/** Store the word clips that no saved lesson has needed yet. The lesson works without them. */
async function saveWordClips(wordClips = {}) {
  const cache = await caches.open(WORD_CACHE);
  const clips = [...new Set(Object.values(wordClips).flat())].filter(Boolean);
  const downloadNext = async () => {
    for (let clip = clips.pop(); clip; clip = clips.pop()) {
      const path = WORD_CLIP_PATH + clip + '/';

      try {
        if (await cache.match(path, { ignoreVary: true })) continue;

        const response = await fetch(path);
        if (response.status === 200) await cache.put(path, response);
      } catch {
        // The next time the app opens online, it tries again.
      }
    }
  };
  await Promise.all(Array.from({ length: WORD_DOWNLOADS }, downloadNext));
}

/** Get the clip list of a lesson that was saved before its clips were ready. */
async function updateWordClips(cache, id) {
  const detail = await fetch('/api/songs/' + encodeURIComponent(id), { cache: 'no-store' });
  if (!detail.ok || changingLessons.has(id)) return undefined;

  const { cues, wordClips } = await detail.json();
  changingLessons.add(id);
  try {
    const record = await lessonRecord(cache, id);
    // The clips follow the words of the cues, so they fit only the same subtitles.
    if (!record || JSON.stringify(cues) !== JSON.stringify(record.lesson.cues)) return undefined;

    const lesson = { ...record.lesson, wordClips };
    await cache.put(LESSON_PATH + encodeURIComponent(id), Response.json({ ...record, lesson }));
    return wordClips;
  } finally {
    changingLessons.delete(id);
  }
}

/** Add missing word clips to all saved lessons. */
async function completeWordClips() {
  const cache = await caches.open(LESSON_CACHE);
  for (const { lesson } of await listLessons()) {
    try {
      const isListed = Object.keys(lesson.wordClips ?? {}).length > 0;
      await saveWordClips(
        isListed ? lesson.wordClips : await updateWordClips(cache, lesson.songId),
      );
    } catch {
      // One unavailable lesson must not stop the others.
    }
  }
}

/** Read the index entry for a previously saved lesson. */
async function lessonRecord(cache, id) {
  const response = await cache.match(LESSON_PATH + encodeURIComponent(id));
  return response ? response.json() : undefined;
}

/** Read the lesson index and reconcile it with the actual saved files. */
async function listLessons() {
  const cache = await caches.open(LESSON_CACHE);
  const entries = await cache.keys();
  const lessons = [];
  for (const entry of entries) {
    if (!new URL(entry.url).pathname.startsWith(LESSON_PATH)) continue;

    const response = await cache.match(entry);
    if (!response) continue;

    const { lesson, mediaKey } = await response.json();
    const audioIsReady = Boolean(await cache.match(mediaKey));
    lessons.push({ lesson, ready: audioIsReady });
  }
  return lessons.sort((first, second) => first.lesson.title.localeCompare(second.lesson.title));
}

/** Read a lesson and its stored audio without using the network. */
async function openLesson(id, includeAudio) {
  const cache = await caches.open(LESSON_CACHE);
  const record = await lessonRecord(cache, id);
  if (!record) return undefined;

  const response = await cache.match(record.mediaKey);
  return {
    lesson: record.lesson,
    ready: Boolean(response),
    audio: includeAudio && response ? await response.blob() : undefined,
  };
}

/** Fetch the lesson and commit the index only after each offline asset is stored. */
async function saveLesson(id, shellUrls) {
  if (changingLessons.has(id)) throw new Error('This lesson is already being updated.');

  changingLessons.add(id);
  try {
    const cache = await caches.open(LESSON_CACHE);
    const mediaKey = MEDIA_PATH + crypto.randomUUID();
    const path = '/api/songs/' + encodeURIComponent(id);
    const detail = await fetch(path, { cache: 'no-store' });
    if (!detail.ok) throw new Error('Could not load the lesson. Try again.');

    const { songId, title, artist, album, genres, durationMs, coverUrl, media, cues, wordClips } =
      await detail.json();
    if (songId !== id || media.kind !== 'audio' || media.url !== path.slice(4) + '/media/') {
      throw new Error('This lesson has an invalid recording.');
    }

    const response = await fetch('/api' + media.url, { cache: 'no-store' });
    if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('audio/')) {
      throw new Error('Could not download the recording. Try again.');
    }

    const audio = await response.blob();
    if (!audio.size) throw new Error('The recording is empty. Try again.');

    await Promise.all([warmModel(), warmShell(shellUrls), saveWordClips(wordClips)]);

    const previous = await lessonRecord(cache, id);
    const lesson = {
      songId,
      title,
      artist,
      album,
      genres,
      durationMs,
      coverUrl,
      cues,
      wordClips,
    };
    await cache.put(mediaKey, new Response(audio));
    try {
      await cache.put(LESSON_PATH + encodeURIComponent(id), Response.json({ lesson, mediaKey }));
    } catch (problem) {
      await cache.delete(mediaKey);
      throw problem;
    }

    if (previous) await cache.delete(previous.mediaKey);
    if (coverUrl) await saveCover(cache, path + '/cover/');
    return { lesson, ready: true };
  } finally {
    changingLessons.delete(id);
  }
}

/** Remove the index and media for one lesson. */
async function removeLesson(id) {
  if (changingLessons.has(id)) throw new Error('This lesson is already being updated.');

  changingLessons.add(id);
  try {
    const cache = await caches.open(LESSON_CACHE);
    const record = await lessonRecord(cache, id);
    await cache.delete(LESSON_PATH + encodeURIComponent(id));
    if (record) await cache.delete(record.mediaKey);
    await cache.delete('/api/songs/' + encodeURIComponent(id) + '/cover/');
  } finally {
    changingLessons.delete(id);
  }
}

self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (!port) return;

  event.waitUntil(
    handleMessage(event.data).then(
      (result) => port.postMessage({ result }),
      (problem) =>
        port.postMessage({
          error: problem instanceof Error ? problem.message : 'Offline storage is unavailable.',
        }),
    ),
  );
});

/** Dispatch offline storage operations from the application. */
async function handleMessage(message) {
  switch (message.action) {
    case 'list':
      return listLessons();
    case 'open':
      return openLesson(message.id, message.includeAudio);
    case 'prepare':
      await Promise.all([warmModel(), warmShell(message.shellUrls)]);
      return completeWordClips();
    case 'save-ready-lesson':
      return saveLesson(message.id, message.shellUrls);
    case 'remove':
      return removeLesson(message.id);
    default:
      throw new Error('Unknown offline operation.');
  }
}
