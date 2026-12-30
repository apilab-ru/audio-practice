import type { PracticeAttempt, PracticeProgress } from '../models/practice-attempt';

const DATABASE = 'audio-practice-progress';
const VERSION = 1;
const ATTEMPTS = 'attempts';
const POSITIONS = 'positions';
const SONG_INDEX = 'songId';

interface Position {
  songId: string;
  cueId: string;
}

/** Wait for an IndexedDB request. */
function complete<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = (): void => resolve(request.result);
    request.onerror = (): void => reject(request.error);
  });
}

/** Open the progress database and create its stores on first use. */
function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, VERSION);
  request.onupgradeneeded = (): void => {
    request.result
      .createObjectStore(ATTEMPTS, { keyPath: 'id' })
      .createIndex(SONG_INDEX, SONG_INDEX);
    request.result.createObjectStore(POSITIONS, { keyPath: 'songId' });
  };

  return complete(request);
}

/** Write one record and wait until it is stored. */
async function put(store: string, record: PracticeAttempt | Position): Promise<void> {
  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(store, 'readwrite');
      transaction.oncomplete = (): void => resolve();
      transaction.onabort = (): void => reject(transaction.error);
      transaction.objectStore(store).put(record);
    });
  } finally {
    database.close();
  }
}

/** Read the current cue and the attempts for a song, oldest first. */
export async function loadProgress(songId: string): Promise<PracticeProgress> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction([ATTEMPTS, POSITIONS]);
    const [position, attempts] = await Promise.all([
      complete<Position | undefined>(transaction.objectStore(POSITIONS).get(songId)),
      complete<PracticeAttempt[]>(
        transaction.objectStore(ATTEMPTS).index(SONG_INDEX).getAll(songId),
      ),
    ]);
    attempts.sort((first, second) => first.attemptedAt.localeCompare(second.attemptedAt));

    return { cueId: position?.cueId, attempts };
  } finally {
    database.close();
  }
}

/** Store a completed attempt. */
export function saveAttempt(attempt: PracticeAttempt): Promise<void> {
  return put(ATTEMPTS, attempt);
}

/** Store the cue to open when the learner returns to the song. */
export function saveCurrentCue(songId: string, cueId: string): Promise<void> {
  return put(POSITIONS, { songId, cueId });
}
