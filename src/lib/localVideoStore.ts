const DB_NAME = 'karaoke_local_videos';
const STORE_NAME = 'files';
const CHANNEL_NAME = 'karaoke_local_video_channel';

const memoryCache = new Map<string, File>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Stores a local MP4/WebM File in memory and IndexedDB so the /display window
 * on the same origin can load it instantaneously without uploading to a server.
 */
export async function saveLocalVideoFile(file: File): Promise<string> {
  const id = crypto.randomUUID();
  memoryCache.set(id, file);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB save failed, falling back to BroadcastChannel handoff:', err);
  }

  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: 'LOCAL_FILE_SAVED', id, file });
    channel.close();
  }

  return id;
}

export async function getLocalVideoFile(id: string): Promise<File | null> {
  const cached = memoryCache.get(id);
  if (cached) return cached;

  try {
    const db = await openDb();
    const file = await new Promise<File | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as File | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (file) {
      memoryCache.set(id, file);
      return file;
    }
  } catch (err) {
    console.warn('IndexedDB read failed:', err);
  }

  return null;
}

export async function deleteLocalVideoFile(id: string): Promise<void> {
  memoryCache.delete(id);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export function subscribeLocalVideoChannel(onFileReceived: (id: string, file: File) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<{ type: string; id: string; file: File }>) => {
    if (event.data?.type === 'LOCAL_FILE_SAVED' && event.data.id && event.data.file) {
      memoryCache.set(event.data.id, event.data.file);
      onFileReceived(event.data.id, event.data.file);
    }
  };
  return () => channel.close();
}
