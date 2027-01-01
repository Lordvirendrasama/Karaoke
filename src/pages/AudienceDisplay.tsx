import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { useEventBranding } from '../lib/brandingStore';
import { getLocalVideoFile, subscribeLocalVideoChannel } from '../lib/localVideoStore';
import { useKaraokeSync } from '../lib/sync';

export function AudienceDisplay() {
  const {
    eventState,
    currentItem,
    nextItem,
    seekRequest,
    advanceQueue,
    reportYouTubeBlocked,
    reportPlaybackTime,
  } = useKaraokeSync();
  const { branding, backgroundUrl, featureUrl } = useEventBranding();

  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localFileMissing, setLocalFileMissing] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [blockedItemId, setBlockedItemId] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedItemRef = useRef<string | null>(null);

  const isPlaying = eventState.playback_status === 'playing';
  const isTransition = eventState.playback_status === 'transition';

  // Keep projector/display screen awake during event
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };

    async function acquireWakeLock() {
      try {
        if (nav.wakeLock && document.visibilityState === 'visible') {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // Wake lock unsupported or denied
      }
    }

    acquireWakeLock();
    document.addEventListener('visibilitychange', acquireWakeLock);

    return () => {
      document.removeEventListener('visibilitychange', acquireWakeLock);
      wakeLock?.release().catch(() => {});
    };
  }, []);

  // Load local video file from IndexedDB / BroadcastChannel when currentItem is local
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setLocalVideoUrl(null);
    setLocalFileMissing(false);

    if (!currentItem || currentItem.source_type !== 'local') {
      return;
    }

    // Server-downloaded MP4 served from /downloads/<id>.mp4
    if (currentItem.local_file_name?.startsWith('/downloads/')) {
      setLocalVideoUrl(currentItem.local_file_name);
      setLocalFileMissing(false);
      return;
    }

    if (!currentItem.local_file_id) {
      return;
    }

    const fileId = currentItem.local_file_id;

    async function loadFile() {
      const file = await getLocalVideoFile(fileId);
      if (!active) return;
      if (file) {
        objectUrl = URL.createObjectURL(file);
        setLocalVideoUrl(objectUrl);
        setLocalFileMissing(false);
      } else {
        setLocalFileMissing(true);
      }
    }

    loadFile();

    const unsubscribe = subscribeLocalVideoChannel((id, file) => {
      if (!active || id !== fileId) return;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(file);
      setLocalVideoUrl(objectUrl);
      setLocalFileMissing(false);
    });

    return () => {
      active = false;
      unsubscribe();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentItem?.id, currentItem?.source_type, currentItem?.local_file_id]);

  // Sync HTML5 <video> play/pause state
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !localVideoUrl) return;

    if (isPlaying) {
      video.play().catch(() => {
        setAutoplayBlocked(true);
      });
    } else {
      video.pause();
    }
  }, [isPlaying, localVideoUrl]);

  const handleTrackCompleted = useCallback(
    (reason: 'completed' | 'skipped' = 'completed') => {
      if (!currentItem) return;
      if (completedItemRef.current === currentItem.id) return;
      completedItemRef.current = currentItem.id;
      advanceQueue(reason);
    },
    [advanceQueue, currentItem]
  );

  // Reset completion & blocked guard when current item changes
  useEffect(() => {
    completedItemRef.current = null;
    setBlockedItemId(null);
  }, [currentItem?.id]);

  // Apply seek command to HTML5 <video>
  useEffect(() => {
    if (!seekRequest || !currentItem || seekRequest.itemId !== currentItem.id) return;
    if (videoRef.current) {
      videoRef.current.currentTime = seekRequest.timeSec;
    }
  }, [seekRequest?.seq, seekRequest?.timeSec, currentItem?.id]);

  const requestUrl = `${window.location.origin}/request`;
  const qrCornerOverlay = (
    <div className="pointer-events-none fixed bottom-5 right-5 z-20 flex flex-col items-center gap-1.5 rounded-2xl bg-black/80 backdrop-blur-md border border-white/15 p-3 shadow-2xl">
      <div className="bg-white p-2 rounded-xl">
        <QRCodeSVG value={requestUrl} size={120} level="M" />
      </div>
      <span className="text-[11px] uppercase tracking-[0.18em] text-zinc-200 font-semibold">
        Scan to Request
      </span>
    </div>
  );

  function handleEnableAudioClick() {
    setAutoplayBlocked(false);
    if (videoRef.current && isPlaying) {
      videoRef.current.play().catch(() => {});
    }
  }

  // 1. End-of-event screen
  if (eventState.event_ended) {
    return (
      <div className="relative h-dvh w-screen bg-[#060608] text-white flex flex-col items-center justify-center p-10 select-none overflow-hidden">
        {backgroundUrl && (
          <img
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/70 pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-3xl">
          {branding.eventHeader && (
            <p className="text-xs sm:text-sm uppercase tracking-[0.3em] text-zinc-400 mb-6">
              {branding.eventHeader}
            </p>
          )}
          <div className="w-16 h-0.5 bg-red-600 mb-8 rounded-full" />
          <h1 className="text-4xl sm:text-6xl font-light tracking-[0.22em] uppercase text-white">
            Thank You For Singing
          </h1>
          <p className="mt-5 text-sm sm:text-base tracking-[0.3em] uppercase text-zinc-400">
            See You Next Time
          </p>
        </div>
      </div>
    );
  }

  // 2. Between-songs transition screen (no video thumbnail)
  if (isTransition && currentItem) {
    return (
      <div className="relative h-dvh w-screen bg-[#060608] text-white flex flex-col items-center justify-center p-10 select-none overflow-hidden">
        {backgroundUrl && (
          <img
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/75 pointer-events-none" />

        {branding.eventHeader && (
          <p className="relative z-10 text-xs sm:text-sm uppercase tracking-[0.3em] text-zinc-400 mb-8 text-center">
            {branding.eventHeader}
          </p>
        )}

        <div className="relative z-10 flex flex-col items-center text-center max-w-3xl">
          <p className="text-xs sm:text-sm uppercase tracking-[0.35em] text-red-500 font-medium mb-4">
            Up Next
          </p>

          <h1 className="text-5xl sm:text-7xl font-semibold tracking-tight text-white mb-4">
            {currentItem.singer_name}
          </h1>
          <p className="text-xl sm:text-3xl text-zinc-200 font-light">
            {currentItem.song_title}
            {currentItem.artist ? <span className="text-zinc-400"> — {currentItem.artist}</span> : null}
          </p>

          {(branding.customMessage || featureUrl) && (
            <div className="mt-10 flex flex-col items-center gap-4 rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 px-6 py-4">
              {featureUrl && (
                <img
                  src={featureUrl}
                  alt=""
                  className="max-h-36 rounded-xl object-contain"
                />
              )}
              {branding.customMessage && (
                <p className="text-base sm:text-xl font-medium text-white tracking-wide">
                  {branding.customMessage}
                </p>
              )}
            </div>
          )}
        </div>
        {qrCornerOverlay}
      </div>
    );
  }

  // 3. Standby screen when no song is active
  if (!currentItem) {
    return (
      <div className="relative h-dvh w-screen bg-[#060608] text-white flex flex-col items-center justify-center p-10 select-none overflow-hidden">
        {backgroundUrl && (
          <img
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/70 pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-3xl">
          {!backgroundUrl && (
            <div className="w-14 h-14 rounded-2xl bg-red-600/10 border border-red-500/25 flex items-center justify-center mb-6">
              <Mic2 className="w-7 h-7 text-red-500" />
            </div>
          )}
          <h1 className="text-2xl sm:text-4xl font-light tracking-[0.25em] uppercase text-white">
            {branding.eventHeader || 'Private Event Karaoke'}
          </h1>
          <p className="mt-3 text-xs sm:text-sm tracking-[0.2em] uppercase text-zinc-400">
            Waiting for the next singer
          </p>

          {(branding.customMessage || featureUrl) && (
            <div className="mt-8 flex flex-col items-center gap-4 rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 px-6 py-4">
              {featureUrl && (
                <img
                  src={featureUrl}
                  alt=""
                  className="max-h-44 rounded-xl object-contain"
                />
              )}
              {branding.customMessage && (
                <p className="text-lg sm:text-2xl font-medium text-white tracking-wide">
                  {branding.customMessage}
                </p>
              )}
            </div>
          )}
        </div>
        {qrCornerOverlay}
      </div>
    );
  }

  const isYoutubeBlockedOnDisplay =
    Boolean(currentItem) && blockedItemId === currentItem?.id;

  // 4. Active Playback View (YouTube or Local Video)
  return (
    <div className="relative h-dvh w-screen bg-black text-white overflow-hidden select-none">
      {/* Main Video Stage */}
      <div className="absolute inset-0">
        {isYoutubeBlockedOnDisplay ? (
          /* Clean, error-free singer screen if YouTube blocks embedding (no video thumbnail) */
          <div className="relative w-full h-full bg-[#060608] flex flex-col items-center justify-center p-10 text-center">
            {backgroundUrl && (
              <img
                src={backgroundUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
              />
            )}
            <div className="relative z-10 flex flex-col items-center">
              <p className="text-xs sm:text-sm uppercase tracking-[0.35em] text-red-500 font-medium mb-4">
                Now Singing
              </p>
              <h1 className="text-5xl sm:text-7xl font-semibold tracking-tight text-white mb-3">
                {currentItem.singer_name}
              </h1>
              <p className="text-xl sm:text-3xl text-zinc-200 font-light">
                {currentItem.song_title}
                {currentItem.artist ? <span className="text-zinc-400"> — {currentItem.artist}</span> : null}
              </p>
            </div>
          </div>
        ) : currentItem.source_type === 'youtube' && currentItem.youtube_video_id ? (
          <YouTubePlayer
            videoId={currentItem.youtube_video_id}
            playing={isPlaying}
            hideErrorOverlay={true}
            seekRequest={
              seekRequest && seekRequest.itemId === currentItem.id
                ? { seq: seekRequest.seq, timeSec: seekRequest.timeSec }
                : null
            }
            onProgress={(cur, dur) => reportPlaybackTime(currentItem.id, cur, dur)}
            onEnded={() => handleTrackCompleted('completed')}
            onBlocked={(reason) => {
              setBlockedItemId(currentItem.id);
              reportYouTubeBlocked(currentItem.id, currentItem.youtube_video_id!, reason);
            }}
          />
        ) : localVideoUrl ? (
          <video
            ref={videoRef}
            src={localVideoUrl}
            className="w-full h-full object-contain bg-black"
            playsInline
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) {
                reportPlaybackTime(currentItem.id, v.currentTime, v.duration);
              }
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) {
                reportPlaybackTime(currentItem.id, v.currentTime, v.duration);
              }
            }}
            onEnded={() => handleTrackCompleted('completed')}
            onError={() => handleTrackCompleted('skipped')}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#060608]">
            <p className="text-sm text-zinc-400">
              {localFileMissing
                ? 'Local video file not found in this browser session.'
                : 'Loading video...'}
            </p>
          </div>
        )}
      </div>

      {/* Unobtrusive Top Overlay: Current Singer + Artwork (top-left) & Next Singer (top-right) */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 flex items-start justify-between gap-4 z-20">
        {/* Current Singer + Artwork */}
        <div className="flex items-center gap-3 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 px-3.5 py-2 shadow-lg max-w-sm">
          {currentItem.artwork_url ? (
            <img
              src={currentItem.artwork_url}
              alt=""
              className="w-11 h-8 object-cover rounded-md bg-zinc-900 shrink-0"
            />
          ) : (
            <div className="w-11 h-8 rounded-md bg-zinc-900 border border-white/10 flex items-center justify-center shrink-0">
              <Mic2 className="w-4 h-4 text-red-500" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.2em] text-red-400 font-semibold leading-none mb-1">
              Now Singing
            </p>
            <p className="text-sm sm:text-base font-semibold text-white truncate leading-tight">
              {currentItem.singer_name}
            </p>
          </div>
        </div>

        {/* Next Singer */}
        {!eventState.queue_ending && nextItem && (
          <div className="rounded-xl bg-black/70 backdrop-blur-md border border-white/10 px-3.5 py-2 shadow-lg text-right max-w-xs">
            <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-400 font-medium leading-none mb-1">
              Up Next
            </p>
            <p className="text-sm sm:text-base font-medium text-white truncate leading-tight">
              {nextItem.singer_name}
            </p>
          </div>
        )}
      </div>

      {/* Optional Autoplay Unblock Prompt */}
      {autoplayBlocked && (
        <button
          type="button"
          onClick={handleEnableAudioClick}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm cursor-pointer"
        >
          <span className="px-6 py-3 rounded-full bg-red-600 text-white text-sm font-semibold tracking-wide shadow-2xl">
            Click anywhere to start playback
          </span>
        </button>
      )}

      {qrCornerOverlay}
    </div>
  );
}
