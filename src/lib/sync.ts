import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventStateRow, GuestRequestRow, QueueItemRow, SourceType } from './database.types';
import { deleteLocalVideoFile } from './localVideoStore';
import { isSupabaseConfigured, supabase } from './supabase';

export type SyncBroadcastMessage =
  | { type: 'PLAYBACK_COMMAND'; status: 'playing' | 'paused'; itemId: string | null }
  | { type: 'PLAYBACK_TIME'; itemId: string; currentTime: number; duration: number }
  | { type: 'SEEK_COMMAND'; itemId: string; timeSec: number }
  | { type: 'YOUTUBE_BLOCKED'; itemId: string; videoId: string; reason: string }
  | { type: 'REFRESH_STATE' }
  | { type: 'DISPLAY_PING' }
  | { type: 'DISPLAY_PONG' };

const SYNC_CHANNEL_NAME = 'karaoke_sync_channel';

const DEFAULT_EVENT_STATE: EventStateRow = {
  id: 1,
  accepting_requests: true,
  queue_ending: false,
  event_ended: false,
  playback_status: 'idle',
  current_item_id: null,
  playback_position_sec: 0,
  updated_at: new Date().toISOString(),
};

export interface AddQueueItemInput {
  singer_name: string;
  song_title: string;
  artist?: string;
  source_type: SourceType;
  youtube_video_id?: string | null;
  youtube_url?: string | null;
  local_file_id?: string | null;
  local_file_name?: string | null;
  artwork_url?: string | null;
}

export function useKaraokeSync(options?: { includeRequests?: boolean }) {
  const includeRequests = options?.includeRequests ?? false;

  const [eventState, setEventState] = useState<EventStateRow>(DEFAULT_EVENT_STATE);
  const [queueItems, setQueueItems] = useState<QueueItemRow[]>([]);
  const [guestRequests, setGuestRequests] = useState<GuestRequestRow[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);
  const [displayConnected, setDisplayConnected] = useState(false);
  const [blockedWarning, setBlockedWarning] = useState<{
    itemId: string;
    videoId: string;
    reason: string;
  } | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState<{
    itemId: string | null;
    currentTime: number;
    duration: number;
  }>({ itemId: null, currentTime: 0, duration: 0 });
  const [seekRequest, setSeekRequest] = useState<{
    seq: number;
    itemId: string;
    timeSec: number;
  } | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const fetchAll = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const [stateRes, queueRes] = await Promise.all([
        supabase.from('event_state').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('queue_items')
          .select('*')
          .order('position', { ascending: true }),
      ]);

      if (stateRes.error) throw stateRes.error;
      if (queueRes.error) throw queueRes.error;

      if (stateRes.data) {
        setEventState(stateRes.data);
      }
      setQueueItems(queueRes.data || []);

      if (includeRequests) {
        const reqRes = await supabase
          .from('guest_requests')
          .select('*')
          .eq('status', 'pending')
          .order('created_at', { ascending: true });
        if (reqRes.error) throw reqRes.error;
        setGuestRequests(reqRes.data || []);
      }

      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync with Supabase');
    } finally {
      setLoading(false);
    }
  }, [includeRequests]);

  const broadcast = useCallback((msg: SyncBroadcastMessage) => {
    channelRef.current?.postMessage(msg);
  }, []);

  useEffect(() => {
    fetchAll();

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (event: MessageEvent<SyncBroadcastMessage>) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'PLAYBACK_COMMAND') {
          setBlockedWarning(null);
          setEventState((prev) => ({
            ...prev,
            playback_status: msg.status,
            current_item_id: msg.itemId,
          }));
        } else if (msg.type === 'PLAYBACK_TIME') {
          setPlaybackProgress({
            itemId: msg.itemId,
            currentTime: msg.currentTime,
            duration: msg.duration,
          });
        } else if (msg.type === 'SEEK_COMMAND') {
          setSeekRequest((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            itemId: msg.itemId,
            timeSec: msg.timeSec,
          }));
          setPlaybackProgress((prev) =>
            prev.itemId === msg.itemId ? { ...prev, currentTime: msg.timeSec } : prev
          );
        } else if (msg.type === 'YOUTUBE_BLOCKED') {
          setBlockedWarning({
            itemId: msg.itemId,
            videoId: msg.videoId,
            reason: msg.reason,
          });
        } else if (msg.type === 'REFRESH_STATE') {
          fetchAll();
        } else if (msg.type === 'DISPLAY_PING') {
          bc.postMessage({ type: 'DISPLAY_PONG' } satisfies SyncBroadcastMessage);
        } else if (msg.type === 'DISPLAY_PONG') {
          setDisplayConnected(true);
        }
      };
    }

    if (!supabase) return;

    const realtime = supabase
      .channel('karaoke_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_state' },
        (payload) => {
          if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
            setEventState(payload.new as EventStateRow);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'queue_items' },
        () => {
          fetchAll();
        }
      );

    if (includeRequests) {
      realtime.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guest_requests' },
        () => {
          fetchAll();
        }
      );
    }

    realtime.subscribe();

    return () => {
      supabase?.removeChannel(realtime);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [fetchAll, includeRequests]);

  const orderedItems = [...queueItems].sort((a, b) => a.position - b.position);

  const currentIndex = orderedItems.findIndex((item) => item.id === eventState.current_item_id);
  const currentItem = currentIndex >= 0 ? orderedItems[currentIndex] : null;

  // Winamp-style: next song is always the item right after currentItem in playlist order
  const nextItem =
    currentIndex >= 0 ? orderedItems[currentIndex + 1] || null : orderedItems[0] || null;

  const queuedItems = orderedItems;

  const updateEventState = useCallback(
    async (patch: Partial<EventStateRow>) => {
      if (!supabase) return;
      setEventState((prev) => ({ ...prev, ...patch }));
      const { error: err } = await supabase.from('event_state').update(patch).eq('id', 1);
      if (err) setError(err.message);
      broadcast({ type: 'REFRESH_STATE' });
    },
    [broadcast]
  );

  const addQueueItem = useCallback(
    async (input: AddQueueItemInput): Promise<QueueItemRow | null> => {
      if (!supabase) return null;
      clearTransitionTimer();

      const maxPos = queueItems.reduce((max, item) => Math.max(max, item.position), 0);
      const shouldStartImmediately = !currentItem && !eventState.event_ended && !eventState.queue_ending;

      const { data, error: err } = await supabase
        .from('queue_items')
        .insert({
          singer_name: input.singer_name.trim(),
          song_title: input.song_title.trim(),
          artist: (input.artist || '').trim(),
          source_type: input.source_type,
          youtube_video_id: input.youtube_video_id ?? null,
          youtube_url: input.youtube_url ?? null,
          local_file_id: input.local_file_id ?? null,
          local_file_name: input.local_file_name ?? null,
          artwork_url: input.artwork_url ?? null,
          position: maxPos + 1,
          status: shouldStartImmediately ? 'playing' : 'queued',
        })
        .select()
        .single();

      if (err) {
        setError(err.message);
        return null;
      }

      if (shouldStartImmediately && data) {
        await updateEventState({
          current_item_id: data.id,
          playback_status: 'playing',
          playback_position_sec: 0,
        });
        broadcast({ type: 'PLAYBACK_COMMAND', status: 'playing', itemId: data.id });
      } else {
        broadcast({ type: 'REFRESH_STATE' });
      }

      await fetchAll();
      return data;
    },
    [
      broadcast,
      clearTransitionTimer,
      currentItem,
      eventState.event_ended,
      eventState.queue_ending,
      fetchAll,
      queueItems,
      updateEventState,
    ]
  );

  const startQueueItem = useCallback(
    async (id: string) => {
      if (!supabase) return;
      clearTransitionTimer();

      // Optimistic local update so Now Playing & Queue reflect immediately
      setQueueItems((prev) =>
        prev.map((item) => {
          if (item.id === id) return { ...item, status: 'playing' };
          if (item.status === 'playing') return { ...item, status: 'queued' };
          return item;
        })
      );

      // Ensure no stale 'playing' items remain in queue_items
      await supabase
        .from('queue_items')
        .update({ status: 'queued' })
        .eq('status', 'playing')
        .neq('id', id);

      await supabase.from('queue_items').update({ status: 'playing' }).eq('id', id);
      await updateEventState({
        current_item_id: id,
        playback_status: 'playing',
        playback_position_sec: 0,
        event_ended: false,
        queue_ending: false,
      });
      broadcast({ type: 'PLAYBACK_COMMAND', status: 'playing', itemId: id });
      await fetchAll();
    },
    [broadcast, clearTransitionTimer, fetchAll, updateEventState]
  );

  const convertQueueItemToLocal = useCallback(
    async (id: string, localUrl: string) => {
      if (!supabase) return;
      await supabase
        .from('queue_items')
        .update({
          source_type: 'local',
          local_file_id: null,
          local_file_name: localUrl,
        })
        .eq('id', id);
      setBlockedWarning(null);
      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [broadcast, fetchAll]
  );

  const replaceQueueItemVersion = useCallback(
    async (
      id: string,
      next: { youtube_video_id: string; youtube_url: string; artwork_url: string | null }
    ) => {
      if (!supabase) return;
      await supabase
        .from('queue_items')
        .update({
          source_type: 'youtube',
          youtube_video_id: next.youtube_video_id,
          youtube_url: next.youtube_url,
          artwork_url: next.artwork_url,
          local_file_id: null,
          local_file_name: null,
        })
        .eq('id', id);
      setBlockedWarning(null);
      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [broadcast, fetchAll]
  );

  const moveQueueItem = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      if (!supabase) return;
      const index = orderedItems.findIndex((item) => item.id === id);
      if (index === -1) return;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= orderedItems.length) return;

      const current = orderedItems[index];
      const swapWith = orderedItems[targetIndex];

      await Promise.all([
        supabase.from('queue_items').update({ position: swapWith.position }).eq('id', current.id),
        supabase.from('queue_items').update({ position: current.position }).eq('id', swapWith.id),
      ]);

      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [broadcast, fetchAll, orderedItems]
  );

  const removeQueueItem = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const item = queueItems.find((q) => q.id === id);
      if (item?.local_file_id) {
        deleteLocalVideoFile(item.local_file_id);
      }

      await supabase.from('queue_items').delete().eq('id', id);

      if (eventState.current_item_id === id) {
        await updateEventState({
          current_item_id: null,
          playback_status: 'idle',
        });
      }

      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [broadcast, eventState.current_item_id, fetchAll, queueItems, updateEventState]
  );

  const clearPlayedItems = useCallback(async () => {
    if (!supabase) return;
    let query = supabase
      .from('queue_items')
      .delete()
      .in('status', ['completed', 'skipped']);

    if (eventState.current_item_id) {
      query = query.neq('id', eventState.current_item_id);
    }

    await query;
    broadcast({ type: 'REFRESH_STATE' });
    await fetchAll();
  }, [broadcast, eventState.current_item_id, fetchAll]);

  const advanceQueue = useCallback(
    async (reason: 'completed' | 'skipped' = 'completed') => {
      if (!supabase) return;
      clearTransitionTimer();

      if (currentItem) {
        await supabase
          .from('queue_items')
          .update({ status: reason })
          .eq('id', currentItem.id);
      }

      if (eventState.queue_ending) {
        await updateEventState({
          current_item_id: null,
          playback_status: 'idle',
          event_ended: true,
        });
        broadcast({ type: 'PLAYBACK_COMMAND', status: 'paused', itemId: null });
        await fetchAll();
        return;
      }

      // Winamp-style: advance strictly to the next item after currentIndex
      const upcoming =
        currentIndex >= 0 ? orderedItems[currentIndex + 1] || null : orderedItems[0] || null;
      if (!upcoming) {
        await updateEventState({
          current_item_id: null,
          playback_status: 'idle',
        });
        broadcast({ type: 'REFRESH_STATE' });
        await fetchAll();
        return;
      }

      // Stay in transition state on /display until the operator clicks Play
      await updateEventState({
        current_item_id: upcoming.id,
        playback_status: 'transition',
        playback_position_sec: 0,
      });

      await supabase.from('queue_items').update({ status: 'playing' }).eq('id', upcoming.id);
      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [
      broadcast,
      clearTransitionTimer,
      currentIndex,
      currentItem,
      eventState.queue_ending,
      fetchAll,
      orderedItems,
      updateEventState,
    ]
  );

  const togglePlayPause = useCallback(async () => {
    if (!currentItem) return;
    const nextStatus = eventState.playback_status === 'playing' ? 'paused' : 'playing';
    await updateEventState({ playback_status: nextStatus });
    broadcast({ type: 'PLAYBACK_COMMAND', status: nextStatus, itemId: currentItem.id });
  }, [broadcast, currentItem, eventState.playback_status, updateEventState]);

  const toggleAcceptingRequests = useCallback(async () => {
    await updateEventState({ accepting_requests: !eventState.accepting_requests });
  }, [eventState.accepting_requests, updateEventState]);

  const endQueueGracefully = useCallback(async () => {
    if (!currentItem) {
      await updateEventState({
        queue_ending: true,
        event_ended: true,
        playback_status: 'idle',
      });
    } else {
      await updateEventState({ queue_ending: true });
    }
  }, [currentItem, updateEventState]);

  const endImmediately = useCallback(async () => {
    clearTransitionTimer();
    if (currentItem && supabase) {
      await supabase.from('queue_items').update({ status: 'skipped' }).eq('id', currentItem.id);
    }
    await updateEventState({
      queue_ending: true,
      event_ended: true,
      current_item_id: null,
      playback_status: 'idle',
    });
    broadcast({ type: 'PLAYBACK_COMMAND', status: 'paused', itemId: null });
    await fetchAll();
  }, [broadcast, currentItem, fetchAll, updateEventState]);

  const reopenEvent = useCallback(async () => {
    await updateEventState({
      queue_ending: false,
      event_ended: false,
      accepting_requests: true,
    });
  }, [updateEventState]);

  const submitGuestRequest = useCallback(
    async (input: { guest_name: string; song_title: string; artist: string }) => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error: err } = await supabase.from('guest_requests').insert({
        guest_name: input.guest_name.trim(),
        song_title: input.song_title.trim(),
        artist: input.artist.trim(),
      });
      if (err) throw err;
    },
    []
  );

  const acceptGuestRequest = useCallback(
    async (requestId: string, queueInput: AddQueueItemInput) => {
      if (!supabase) return;
      const added = await addQueueItem(queueInput);
      if (!added) return;
      await supabase
        .from('guest_requests')
        .update({ status: 'accepted', assigned_queue_item_id: added.id })
        .eq('id', requestId);
      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [addQueueItem, broadcast, fetchAll]
  );

  const rejectGuestRequest = useCallback(
    async (requestId: string) => {
      if (!supabase) return;
      await supabase.from('guest_requests').update({ status: 'rejected' }).eq('id', requestId);
      broadcast({ type: 'REFRESH_STATE' });
      await fetchAll();
    },
    [broadcast, fetchAll]
  );

  const pingDisplay = useCallback(() => {
    setDisplayConnected(false);
    broadcast({ type: 'DISPLAY_PING' });
  }, [broadcast]);

  const reportYouTubeBlocked = useCallback(
    (itemId: string, videoId: string, reason: string) => {
      setBlockedWarning({ itemId, videoId, reason });
      broadcast({ type: 'YOUTUBE_BLOCKED', itemId, videoId, reason });
    },
    [broadcast]
  );

  const reportPlaybackTime = useCallback(
    (itemId: string, currentTime: number, duration: number) => {
      setPlaybackProgress({ itemId, currentTime, duration });
      broadcast({ type: 'PLAYBACK_TIME', itemId, currentTime, duration });
    },
    [broadcast]
  );

  const seekTo = useCallback(
    (itemId: string, timeSec: number) => {
      setPlaybackProgress((prev) => ({ ...prev, itemId, currentTime: timeSec }));
      broadcast({ type: 'SEEK_COMMAND', itemId, timeSec });
    },
    [broadcast]
  );

  return {
    eventState,
    currentItem,
    queuedItems,
    nextItem,
    guestRequests,
    loading,
    error,
    displayConnected,
    blockedWarning,
    playbackProgress,
    seekRequest,
    addQueueItem,
    startQueueItem,
    convertQueueItemToLocal,
    replaceQueueItemVersion,
    moveQueueItem,
    removeQueueItem,
    clearPlayedItems,
    advanceQueue,
    togglePlayPause,
    toggleAcceptingRequests,
    endQueueGracefully,
    endImmediately,
    reopenEvent,
    submitGuestRequest,
    acceptGuestRequest,
    rejectGuestRequest,
    pingDisplay,
    reportYouTubeBlocked,
    reportPlaybackTime,
    seekTo,
    broadcast,
    refresh: fetchAll,
  };
}
