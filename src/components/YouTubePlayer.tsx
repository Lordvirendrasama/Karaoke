import { useEffect, useRef, useState } from 'react';

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  loadVideoById: (videoId: string) => void;
  destroy: () => void;
  getPlayerState: () => number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };

    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

function formatYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID.';
    case 5:
      return 'YouTube HTML5 player error.';
    case 100:
      return 'Video not found or private.';
    case 101:
    case 150:
      return 'Embedding disabled by uploader.';
    default:
      return `YouTube playback error (code ${code}).`;
  }
}

interface YouTubePlayerProps {
  videoId: string;
  playing: boolean;
  muted?: boolean;
  hideErrorOverlay?: boolean;
  seekRequest?: { seq: number; timeSec: number } | null;
  onProgress?: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onBlocked?: (reason: string) => void;
}

export function YouTubePlayer({
  videoId,
  playing,
  muted = false,
  hideErrorOverlay = false,
  seekRequest,
  onProgress,
  onEnded,
  onBlocked,
}: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const onEndedRef = useRef(onEnded);
  const onBlockedRef = useRef(onBlocked);
  const onProgressRef = useRef(onProgress);
  const playingRef = useRef(playing);
  const mutedRef = useRef(muted);

  onEndedRef.current = onEnded;
  onBlockedRef.current = onBlocked;
  onProgressRef.current = onProgress;
  playingRef.current = playing;
  mutedRef.current = muted;

  useEffect(() => {
    let destroyed = false;
    setErrorMsg(null);
    readyRef.current = false;

    loadYouTubeIframeApi().then(() => {
      if (destroyed || !containerRef.current || !window.YT?.Player) return;

      containerRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.className = 'w-full h-full';
      containerRef.current.appendChild(mountNode);

      playerRef.current = new window.YT.Player(mountNode, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: playingRef.current ? 1 : 0,
          enablejsapi: 1,
          origin: window.location.origin,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          fs: 0,
        },
        events: {
          onReady: (event) => {
            if (destroyed) return;
            readyRef.current = true;
            if (mutedRef.current) {
              event.target.mute();
            }
            if (playingRef.current) {
              event.target.playVideo();
            } else {
              event.target.pauseVideo();
            }
          },
          onStateChange: (event) => {
            if (destroyed) return;
            const endedState = window.YT?.PlayerState?.ENDED ?? 0;
            if (event.data === endedState) {
              onEndedRef.current();
            }
          },
          onError: (event) => {
            if (destroyed) return;
            const msg = formatYouTubeError(event.data);
            setErrorMsg(msg);
            onBlockedRef.current?.(msg);
          },
        },
      });
    });

    return () => {
      destroyed = true;
      readyRef.current = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore destroy errors
      }
      playerRef.current = null;
    };
  }, [videoId]);

  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    try {
      if (muted) {
        playerRef.current.mute();
      } else {
        playerRef.current.unMute();
      }
      if (playing) {
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
      }
    } catch {
      // Ignore player state errors
    }
  }, [playing, muted]);

  useEffect(() => {
    if (!seekRequest || !readyRef.current || !playerRef.current) return;
    try {
      playerRef.current.seekTo(seekRequest.timeSec, true);
    } catch {
      // Ignore seek errors
    }
  }, [seekRequest?.seq]);

  useEffect(() => {
    if (!onProgressRef.current) return;
    const timer = window.setInterval(() => {
      if (!readyRef.current || !playerRef.current) return;
      try {
        const cur = playerRef.current.getCurrentTime?.() ?? 0;
        const dur = playerRef.current.getDuration?.() ?? 0;
        if (dur > 0) {
          onProgressRef.current?.(cur, dur);
        }
      } catch {
        // Ignore polling errors
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [videoId]);

  return (
    <div className="relative w-full h-full bg-black">
      <div ref={containerRef} className="w-full h-full" />
      {errorMsg && !hideErrorOverlay && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 p-8 text-center">
          <p className="text-lg font-medium text-white mb-2">Embed Blocked</p>
          <p className="text-sm text-zinc-400 max-w-md">{errorMsg}</p>
        </div>
      )}
    </div>
  );
}
