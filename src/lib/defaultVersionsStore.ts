import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

export interface DefaultSongVersion {
  id: string;
  songTitle: string;
  artist: string;
  tag?: string;
  videoId: string;
  videoTitle: string;
  channelTitle: string;
  thumbnailUrl: string;
  savedAt: string;
}

const STORAGE_KEY = 'karaoke_default_versions_v1';
const CHANNEL_NAME = 'karaoke_default_versions_channel';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadDefaults(): Record<string, DefaultSongVersion> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DefaultSongVersion>;
  } catch {
    return {};
  }
}

export function useDefaultVersions() {
  const [defaults, setDefaults] = useState<Record<string, DefaultSongVersion>>(() => loadDefaults());

  const persistLocal = useCallback((next: Record<string, DefaultSongVersion>) => {
    setDefaults(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'DEFAULTS_UPDATED', data: next });
      ch.close();
    }
  }, []);

  const fetchFromSupabase = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.from('default_versions').select('*');
      if (error || !data) return;
      const merged: Record<string, DefaultSongVersion> = { ...loadDefaults() };
      for (const row of data) {
        merged[row.id] = {
          id: row.id,
          songTitle: row.song_title,
          artist: row.artist,
          tag: row.tag ?? undefined,
          videoId: row.video_id,
          videoTitle: row.video_title,
          channelTitle: row.channel_title,
          thumbnailUrl: row.thumbnail_url,
          savedAt: row.saved_at,
        };
      }
      persistLocal(merged);
    } catch {
      // Table may not exist yet; keep localStorage fallback
    }
  }, [persistLocal]);

  useEffect(() => {
    fetchFromSupabase();

    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

    if (channel) {
      channel.onmessage = (
        event: MessageEvent<{ type: string; data?: Record<string, DefaultSongVersion> }>
      ) => {
        if (event.data?.type === 'DEFAULTS_UPDATED' && event.data.data) {
          setDefaults(event.data.data);
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setDefaults(loadDefaults());
      }
    };
    window.addEventListener('storage', onStorage);

    const realtime = supabase
      ? supabase
          .channel('karaoke_default_versions_rt')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'default_versions' },
            () => {
              fetchFromSupabase();
            }
          )
          .subscribe()
      : null;

    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
      if (realtime && supabase) {
        supabase.removeChannel(realtime);
      }
    };
  }, [fetchFromSupabase]);

  const saveDefaultVersion = useCallback(
    (entry: Omit<DefaultSongVersion, 'savedAt'>) => {
      const savedAt = new Date().toISOString();
      const current = loadDefaults();
      const next: Record<string, DefaultSongVersion> = {
        ...current,
        [entry.id]: {
          ...entry,
          savedAt,
        },
      };
      persistLocal(next);

      if (supabase) {
        supabase
          .from('default_versions')
          .upsert({
            id: entry.id,
            song_title: entry.songTitle,
            artist: entry.artist,
            tag: entry.tag ?? null,
            video_id: entry.videoId,
            video_title: entry.videoTitle,
            channel_title: entry.channelTitle,
            thumbnail_url: entry.thumbnailUrl,
            saved_at: savedAt,
          })
          .then(() => {});
      }
    },
    [persistLocal]
  );

  const removeDefaultVersion = useCallback(
    (id: string) => {
      const current = loadDefaults();
      const next = { ...current };
      delete next[id];
      persistLocal(next);

      if (supabase) {
        supabase.from('default_versions').delete().eq('id', id).then(() => {});
      }
    },
    [persistLocal]
  );

  const findMatchingDefault = useCallback(
    (songTitle: string): DefaultSongVersion | null => {
      const target = normalize(songTitle);
      if (!target) return null;

      const list = Object.values(defaults);
      const exact = list.find((d) => normalize(d.songTitle) === target);
      if (exact) return exact;

      return (
        list.find((d) => {
          const norm = normalize(d.songTitle);
          return norm.length >= 4 && (target.includes(norm) || norm.includes(target));
        }) || null
      );
    },
    [defaults]
  );

  return {
    defaults,
    defaultsList: Object.values(defaults),
    saveDefaultVersion,
    removeDefaultVersion,
    findMatchingDefault,
  };
}
