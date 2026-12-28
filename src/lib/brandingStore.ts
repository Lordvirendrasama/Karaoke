import { useCallback, useEffect, useState } from 'react';

export interface EventBranding {
  eventHeader: string;
  customMessage: string;
  bgUpdatedAt: number;
  featureUpdatedAt: number;
}

const STORAGE_KEY = 'karaoke_event_branding_v1';
const CHANNEL_NAME = 'karaoke_branding_channel';
const DB_NAME = 'karaoke_branding_db';
const STORE_NAME = 'images';

const DEFAULT_BRANDING: EventBranding = {
  eventHeader: '',
  customMessage: '',
  bgUpdatedAt: 0,
  featureUpdatedAt: 0,
};

function loadBranding(): EventBranding {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    return { ...DEFAULT_BRANDING, ...(JSON.parse(raw) as Partial<EventBranding>) };
  } catch {
    return DEFAULT_BRANDING;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveImageBlob(key: 'background' | 'feature', file: File | null): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    if (file) {
      store.put(file, key);
    } else {
      store.delete(key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadImageBlob(key: 'background' | 'feature'): Promise<Blob | null> {
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export function useEventBranding() {
  const [branding, setBranding] = useState<EventBranding>(() => loadBranding());
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null);
  const [featureUrl, setFeatureUrl] = useState<string | null>(null);

  const refreshImages = useCallback(async () => {
    const [bgBlob, featBlob] = await Promise.all([
      loadImageBlob('background'),
      loadImageBlob('feature'),
    ]);

    setBackgroundUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bgBlob ? URL.createObjectURL(bgBlob) : null;
    });

    setFeatureUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return featBlob ? URL.createObjectURL(featBlob) : null;
    });
  }, []);

  useEffect(() => {
    refreshImages();

    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

    if (channel) {
      channel.onmessage = (event: MessageEvent<{ type: string; branding?: EventBranding }>) => {
        if (event.data?.type === 'BRANDING_UPDATED' && event.data.branding) {
          setBranding(event.data.branding);
          refreshImages();
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setBranding(loadBranding());
        refreshImages();
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [refreshImages]);

  const persistAndBroadcast = useCallback((next: EventBranding) => {
    setBranding(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'BRANDING_UPDATED', branding: next });
      ch.close();
    }
  }, []);

  const updateText = useCallback(
    (patch: Partial<Pick<EventBranding, 'eventHeader' | 'customMessage'>>) => {
      const next = { ...loadBranding(), ...patch };
      persistAndBroadcast(next);
    },
    [persistAndBroadcast]
  );

  const setImage = useCallback(
    async (key: 'background' | 'feature', file: File | null) => {
      await saveImageBlob(key, file);
      const current = loadBranding();
      const next: EventBranding = {
        ...current,
        bgUpdatedAt: key === 'background' ? (file ? Date.now() : 0) : current.bgUpdatedAt,
        featureUpdatedAt: key === 'feature' ? (file ? Date.now() : 0) : current.featureUpdatedAt,
      };
      persistAndBroadcast(next);
      await refreshImages();
    },
    [persistAndBroadcast, refreshImages]
  );

  return {
    branding,
    backgroundUrl,
    featureUrl,
    updateText,
    setImage,
  };
}
