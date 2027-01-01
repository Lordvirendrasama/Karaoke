import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  FileVideo,
  Image as ImageIcon,
  Inbox,
  ListChecks,
  ListMusic,
  Loader2,
  Lock,
  Mic2,
  Monitor,
  Pause,
  Play,
  Plus,
  Power,
  QrCode,
  RotateCcw,
  Search,
  SkipForward,
  Smartphone,
  Sparkles,
  StopCircle,
  Trash2,
  Tv,
  VolumeX,
  X,
} from 'lucide-react';
import { GuestRequestCard } from '../components/GuestRequestCard';
import { lockOperatorSession } from '../components/OperatorGate';
import { QrCodeModal } from '../components/QrCodeModal';
import { YouTubePreviewModal } from '../components/YouTubePreviewModal';
import { useEventBranding } from '../lib/brandingStore';
import { useDefaultVersions } from '../lib/defaultVersionsStore';
import { saveLocalVideoFile } from '../lib/localVideoStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { useKaraokeSync } from '../lib/sync';
import {
  buildYouTubeSearchUrl,
  extractYouTubeId,
  fetchYouTubeOEmbed,
  getYouTubeThumbnailUrl,
  searchYouTubeKaraoke,
  type YouTubeSearchResult,
} from '../lib/youtube';

export function OperatorDashboard() {
  const {
    eventState,
    currentItem,
    queuedItems,
    nextItem,
    guestRequests,
    loading,
    error,
    blockedWarning,
    playbackProgress,
    addQueueItem,
    startQueueItem,
    convertQueueItemToLocal,
    moveQueueItem,
    removeQueueItem,
    clearPlayedItems,
    advanceQueue,
    togglePlayPause,
    toggleAcceptingRequests,
    endQueueGracefully,
    endImmediately,
    reopenEvent,
    acceptGuestRequest,
    rejectGuestRequest,
    seekTo,
  } = useKaraokeSync({ includeRequests: true });

  const { branding, backgroundUrl, featureUrl, updateText, setImage } = useEventBranding();
  const { defaultsList, findMatchingDefault } = useDefaultVersions();
  const [qrOpen, setQrOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<{ videoId: string; title: string } | null>(null);
  const [addMode, setAddMode] = useState<'youtube' | 'local'>('youtube');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const singerInputRef = useRef<HTMLInputElement | null>(null);

  // YouTube Add + Smart Suggestor Form
  const [ytSinger, setYtSinger] = useState('');
  const [ytSongQuery, setYtSongQuery] = useState('');
  const [ytSuggestions, setYtSuggestions] = useState<YouTubeSearchResult[]>([]);
  const [ytSearchStatus, setYtSearchStatus] = useState<'idle' | 'loading' | 'ok' | 'no_key' | 'error'>('idle');
  const [ytUrl, setYtUrl] = useState('');
  const [ytTitleOverride, setYtTitleOverride] = useState('');
  const [ytArtistOverride, setYtArtistOverride] = useState('');
  const [ytAdding, setYtAdding] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  const matchedQuickDefault = ytSongQuery.trim().length >= 3 ? findMatchingDefault(ytSongQuery) : null;

  useEffect(() => {
    const query = ytSongQuery.trim();
    if (query.length < 3) {
      setYtSuggestions([]);
      setYtSearchStatus('idle');
      return;
    }

    let cancelled = false;
    setYtSearchStatus('loading');
    const timer = window.setTimeout(() => {
      searchYouTubeKaraoke(query, '').then((res) => {
        if (cancelled) return;
        setYtSuggestions(res.results);
        setYtSearchStatus(res.status);
      });
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ytSongQuery]);

  async function handleSelectSuggestedTrack(result: YouTubeSearchResult) {
    setYtError(null);
    if (!ytSinger.trim()) {
      setYtError('Please enter the singer name first.');
      return;
    }
    setYtAdding(true);
    try {
      await addQueueItem({
        singer_name: ytSinger,
        song_title: ytSongQuery.trim() || result.title,
        artist: ytArtistOverride.trim() || result.channelTitle,
        source_type: 'youtube',
        youtube_video_id: result.videoId,
        youtube_url: `https://www.youtube.com/watch?v=${result.videoId}`,
        artwork_url: result.thumbnailUrl,
      });
      setYtSinger('');
      setYtSongQuery('');
      setYtSuggestions([]);
      setYtSearchStatus('idle');
    } finally {
      setYtAdding(false);
    }
  }

  // Local Video Add Form
  const [localSinger, setLocalSinger] = useState('');
  const [localTitle, setLocalTitle] = useState('');
  const [localArtist, setLocalArtist] = useState('');
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localAdding, setLocalAdding] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const localFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const featureFileRef = useRef<HTMLInputElement | null>(null);

  function openAudienceDisplay() {
    window.open('/display', 'karaoke_audience_display', 'noopener,width=1280,height=720');
  }

  function openGuestRequestWindow() {
    window.open('/request', 'karaoke_guest_request', 'noopener,width=430,height=820');
  }

  function openVersionsCheckWindow() {
    window.open('/versions', 'karaoke_versions_check', 'noopener,width=430,height=820');
  }

  function openPerfectSelectorWindow() {
    window.open('/perfect-versions', 'karaoke_perfect_selector', 'noopener,width=460,height=860');
  }

  async function downloadYouTubeMp4(urlOrId: string): Promise<{ localUrl: string; videoId: string }> {
    const res = await fetch('/api/download-youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urlOrId }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'Local yt-dlp download is only available when running the local dev server on your laptop.'
      );
    }
    const data = (await res.json()) as { ok?: boolean; localUrl?: string; videoId?: string; error?: string };
    if (!res.ok || !data.localUrl || !data.videoId) {
      throw new Error(data.error || 'Failed to download video.');
    }
    return { localUrl: data.localUrl, videoId: data.videoId };
  }

  async function handleDownloadAndConvertItem(itemId: string, videoId: string) {
    setDownloadError(null);
    setDownloadingId(itemId);
    try {
      const { localUrl } = await downloadYouTubeMp4(videoId);
      await convertQueueItemToLocal(itemId, localUrl);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleAddYouTube(e: FormEvent) {
    e.preventDefault();
    setYtError(null);

    const videoId = extractYouTubeId(ytUrl);
    if (!videoId) {
      setYtError('Please enter a valid YouTube URL or 11-character video ID.');
      return;
    }
    if (!ytSinger.trim()) {
      setYtError('Please enter the singer name.');
      return;
    }

    setYtAdding(true);
    try {
      const oembed = await fetchYouTubeOEmbed(videoId);
      const songTitle = ytTitleOverride.trim() || oembed?.title || 'YouTube Karaoke';
      const artist = ytArtistOverride.trim() || oembed?.authorName || '';

      await addQueueItem({
        singer_name: ytSinger,
        song_title: songTitle,
        artist,
        source_type: 'youtube',
        youtube_video_id: videoId,
        youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
        artwork_url: oembed?.thumbnailUrl || getYouTubeThumbnailUrl(videoId),
      });

      setYtSinger('');
      setYtUrl('');
      setYtTitleOverride('');
      setYtArtistOverride('');
    } finally {
      setYtAdding(false);
    }
  }

  async function handleDownloadAndAddYouTube() {
    setYtError(null);
    const videoId = extractYouTubeId(ytUrl);
    if (!videoId) {
      setYtError('Please enter a valid YouTube URL or 11-character video ID.');
      return;
    }
    if (!ytSinger.trim()) {
      setYtError('Please enter the singer name.');
      return;
    }

    setYtAdding(true);
    try {
      const [{ localUrl }, oembed] = await Promise.all([
        downloadYouTubeMp4(videoId),
        fetchYouTubeOEmbed(videoId),
      ]);
      const songTitle = ytTitleOverride.trim() || oembed?.title || 'Downloaded Karaoke';
      const artist = ytArtistOverride.trim() || oembed?.authorName || '';

      await addQueueItem({
        singer_name: ytSinger,
        song_title: songTitle,
        artist,
        source_type: 'local',
        youtube_video_id: videoId,
        local_file_name: localUrl,
        artwork_url: oembed?.thumbnailUrl || getYouTubeThumbnailUrl(videoId),
      });

      setYtSinger('');
      setYtUrl('');
      setYtTitleOverride('');
      setYtArtistOverride('');
    } catch (err) {
      setYtError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setYtAdding(false);
    }
  }

  function handleLocalFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    setLocalFile(file);
    if (file && !localTitle.trim()) {
      setLocalTitle(file.name.replace(/\.(mp4|webm)$/i, ''));
    }
  }

  async function handleAddLocal(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);

    if (!localSinger.trim()) {
      setLocalError('Please enter the singer name.');
      return;
    }
    if (!localFile) {
      setLocalError('Please choose an MP4 or WebM video file.');
      return;
    }

    setLocalAdding(true);
    try {
      const localFileId = await saveLocalVideoFile(localFile);
      await addQueueItem({
        singer_name: localSinger,
        song_title: localTitle.trim() || localFile.name.replace(/\.(mp4|webm)$/i, ''),
        artist: localArtist,
        source_type: 'local',
        local_file_id: localFileId,
        local_file_name: localFile.name,
      });

      setLocalSinger('');
      setLocalTitle('');
      setLocalArtist('');
      setLocalFile(null);
      if (localFileRef.current) localFileRef.current.value = '';
    } finally {
      setLocalAdding(false);
    }
  }

  const isPlaying = eventState.playback_status === 'playing';
  const isTransition = eventState.playback_status === 'transition';

  const activeProgress =
    currentItem && playbackProgress.itemId === currentItem.id
      ? playbackProgress
      : { currentTime: 0, duration: 0 };

  const playedCount = queuedItems.filter(
    (item) =>
      (item.status === 'completed' || item.status === 'skipped') &&
      item.id !== currentItem?.id
  ).length;

  function formatTime(sec: number): string {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  return (
    <div className="min-h-dvh bg-[#08080a] text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#08080a]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Status */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <Mic2 className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white leading-tight">
                Karaoke Operator
              </h1>
              <p className="text-[11px] text-zinc-400">
                {!isSupabaseConfigured
                  ? 'Supabase not configured'
                  : eventState.event_ended
                    ? 'Event ended'
                    : eventState.queue_ending
                      ? 'Ending after current song'
                      : 'Live event session'}
              </p>
            </div>
          </div>

          {/* Windows & Event Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 pr-2 border-r border-zinc-800">
              <button
                type="button"
                onClick={openAudienceDisplay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Monitor className="w-3.5 h-3.5 text-red-400" />
                Display
              </button>

              <button
                type="button"
                onClick={openGuestRequestWindow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                title="Open /request in a mobile-sized window to test"
              >
                <Smartphone className="w-3.5 h-3.5 text-zinc-400" />
                Test Phone
              </button>

              <button
                type="button"
                onClick={openVersionsCheckWindow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                title="Open /versions to check and swap karaoke versions"
              >
                <ListChecks className="w-3.5 h-3.5 text-zinc-400" />
                Versions
              </button>

              <button
                type="button"
                onClick={openPerfectSelectorWindow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                title="Open /perfect-versions to swipe & save default karaoke versions"
              >
                <Sparkles className="w-3.5 h-3.5 text-red-400" />
                Perfect Selector
              </button>

              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-zinc-400" />
                QR Code
              </button>

              <button
                type="button"
                onClick={lockOperatorSession}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Lock Operator Dashboard"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={toggleAcceptingRequests}
              disabled={!isSupabaseConfigured || eventState.event_ended}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                eventState.accepting_requests
                  ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/80'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  eventState.accepting_requests ? 'bg-emerald-400' : 'bg-zinc-500'
                }`}
              />
              {eventState.accepting_requests ? 'Requests Open' : 'Requests Paused'}
            </button>

            {eventState.event_ended ? (
              <button
                type="button"
                onClick={reopenEvent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reopen Event
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={endQueueGracefully}
                  disabled={!isSupabaseConfigured || eventState.queue_ending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-amber-300 disabled:opacity-40 transition-colors cursor-pointer"
                  title="Stop advancing after the current song finishes"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  {eventState.queue_ending ? 'Ending...' : 'End Queue'}
                </button>

                <button
                  type="button"
                  onClick={endImmediately}
                  disabled={!isSupabaseConfigured}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600/25 border border-red-500/35 text-xs font-medium text-red-300 disabled:opacity-40 transition-colors cursor-pointer"
                  title="Jump straight to Thank You For Singing screen"
                >
                  <Power className="w-3.5 h-3.5" />
                  End Now
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Alerts */}
      {!isSupabaseConfigured && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
          <div className="rounded-xl bg-amber-950/40 border border-amber-800/60 px-4 py-3 text-xs text-amber-200">
            <strong>Supabase not configured:</strong> Copy <code className="font-mono">.env.example</code> to{' '}
            <code className="font-mono">.env</code>, add your Supabase URL and anon key, and run{' '}
            <code className="font-mono">supabase/schema.sql</code> in your Supabase SQL Editor.
          </div>
        </div>
      )}

      {error && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-xl bg-red-950/50 border border-red-800/60 px-4 py-3 text-xs text-red-300">
            Sync error: {error}
          </div>
        </div>
      )}

      {downloadError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-xl bg-amber-950/50 border border-amber-800/60 px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
            <span>{downloadError}</span>
            <button
              type="button"
              onClick={() => setDownloadError(null)}
              className="text-amber-400 hover:text-white text-xs font-medium cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Winamp Layout: Left = Guest Requests, Center = Stage & Controls, Right = Playlist Queue */}
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Persistent Sidebar: Guest Requests */}
        <aside className="lg:col-span-3 lg:sticky lg:top-[68px]">
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-4 flex flex-col lg:max-h-[calc(100dvh-5.5rem)]">
            <div className="flex items-center justify-between mb-3 shrink-0">
              <div className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-red-500" />
                <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-semibold">
                  Guest Requests
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-red-600/20 border border-red-500/30 text-xs font-semibold text-red-300">
                {guestRequests.length}
              </span>
            </div>

            {guestRequests.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-xs text-zinc-400">No pending guest requests</p>
                <p className="text-[11px] text-zinc-600">
                  Share the QR code so guests can submit songs.
                </p>
              </div>
            ) : (
              <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                {guestRequests.map((req) => (
                  <GuestRequestCard
                    key={req.id}
                    request={req}
                    onAssign={acceptGuestRequest}
                    onReject={rejectGuestRequest}
                    onPreviewVideo={(videoId, title) => setPreviewTarget({ videoId, title })}
                  />
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Center Column: Now Playing + Add to Queue + Event Branding */}
        <div className="lg:col-span-5 space-y-5">
          {/* Now Playing Card */}
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] uppercase tracking-[0.18em] font-semibold ${
                    isTransition
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : isPlaying
                        ? 'bg-red-600 text-white'
                        : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {isTransition
                    ? 'On Stage — Waiting to Start'
                    : isPlaying
                      ? 'Now Playing'
                      : currentItem
                        ? 'Paused'
                        : 'Standby'}
                </span>
              </div>

              {currentItem && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-medium text-zinc-300">
                  {currentItem.source_type === 'youtube' ? (
                    <>
                      <Tv className="w-3.5 h-3.5 text-red-500" />
                      YouTube
                    </>
                  ) : (
                    <>
                      <FileVideo className="w-3.5 h-3.5 text-red-400" />
                      Local
                    </>
                  )}
                </span>
              )}
            </div>

            {currentItem ? (
              <div className="space-y-4">
                <div className="flex items-center gap-4 min-w-0">
                  {currentItem.artwork_url ? (
                    <img
                      src={currentItem.artwork_url}
                      alt=""
                      className="w-24 h-16 object-cover rounded-xl bg-zinc-900 border border-zinc-800 shrink-0"
                    />
                  ) : (
                    <div className="w-24 h-16 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      <FileVideo className="w-6 h-6 text-zinc-500" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-red-400 mb-0.5">
                      Singer: <span className="text-white font-semibold">{currentItem.singer_name}</span>
                    </p>
                    <h2 className="text-lg font-semibold text-white truncate">
                      {currentItem.song_title}
                    </h2>
                    <p className="text-xs text-zinc-400 truncate">
                      {currentItem.artist || (currentItem.local_file_name ?? 'Karaoke Track')}
                    </p>
                  </div>
                </div>

                {/* Seekbar synced with Audience Display */}
                <div className="space-y-1">
                  <input
                    type="range"
                    min={0}
                    max={activeProgress.duration > 0 ? activeProgress.duration : 100}
                    step={1}
                    disabled={activeProgress.duration <= 0 || isTransition}
                    value={Math.min(activeProgress.currentTime, activeProgress.duration || 100)}
                    onChange={(e) => seekTo(currentItem.id, Number(e.target.value))}
                    className="w-full h-1.5 rounded-lg appearance-none bg-zinc-800 accent-red-600 cursor-pointer disabled:opacity-40"
                    aria-label="Seek playback position"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-zinc-500">
                    <span>{formatTime(activeProgress.currentTime)}</span>
                    <span>{formatTime(activeProgress.duration)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer ${
                        isTransition
                          ? 'bg-emerald-600 hover:bg-emerald-500'
                          : 'bg-red-600 hover:bg-red-500'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-4 h-4" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          {isTransition ? 'Start Singing' : 'Play'}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => advanceQueue('skipped')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                      Skip
                    </button>
                  </div>

                  {currentItem.source_type === 'youtube' && currentItem.youtube_video_id && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            videoId: currentItem.youtube_video_id!,
                            title: currentItem.song_title,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-emerald-300 transition-colors cursor-pointer"
                        title="Test muted on laptop (no speaker audio)"
                      >
                        <VolumeX className="w-3.5 h-3.5" />
                        Preview
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === currentItem.id}
                        onClick={() =>
                          handleDownloadAndConvertItem(currentItem.id, currentItem.youtube_video_id!)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 disabled:opacity-50 transition-colors cursor-pointer"
                        title="Download MP4 locally via yt-dlp"
                      >
                        {downloadingId === currentItem.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-red-400" />
                        )}
                        {downloadingId === currentItem.id ? 'Downloading...' : 'Download MP4'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : nextItem && !eventState.event_ended ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
                <div>
                  <p className="text-xs font-medium text-zinc-400 mb-0.5">
                    Ready to Start — Singer: <span className="text-white">{nextItem.singer_name}</span>
                  </p>
                  <h2 className="text-lg font-semibold text-white">{nextItem.song_title}</h2>
                  {nextItem.artist && <p className="text-xs text-zinc-400">{nextItem.artist}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => startQueueItem(nextItem.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
                >
                  <Play className="w-4 h-4" />
                  Start Song
                </button>
              </div>
            ) : (
              <div className="py-5 text-center text-sm text-zinc-500">
                {eventState.event_ended
                  ? 'Event has ended. Audience display is showing "THANK YOU FOR SINGING".'
                  : 'No song currently playing. Add a song below or accept a guest request.'}
              </div>
            )}

            <div className="pt-3 border-t border-zinc-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-400 font-semibold shrink-0">
                  Up Next
                </span>
                {eventState.queue_ending ? (
                  <span className="text-amber-300 font-medium">Queue ending after this song</span>
                ) : nextItem ? (
                  <span className="text-zinc-200 truncate">
                    <strong className="text-red-400 font-semibold">{nextItem.singer_name}</strong>
                    {' — '}
                    {nextItem.song_title}
                    {nextItem.artist ? <span className="text-zinc-400"> ({nextItem.artist})</span> : null}
                  </span>
                ) : (
                  <span className="text-zinc-500">End of playlist</span>
                )}
              </div>
            </div>

            {currentItem &&
              blockedWarning &&
              blockedWarning.itemId === currentItem.id &&
              currentItem.youtube_video_id && (
                <div className="rounded-xl bg-amber-950/40 border border-amber-800/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-200">
                    <strong className="font-semibold">Channel blocked embedding:</strong>{' '}
                    Download it as an MP4 to play seamlessly inside Audience Display.
                  </div>
                  <button
                    type="button"
                    disabled={downloadingId === currentItem.id}
                    onClick={() =>
                      handleDownloadAndConvertItem(currentItem.id, currentItem.youtube_video_id!)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
                  >
                    {downloadingId === currentItem.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {downloadingId === currentItem.id ? 'Downloading...' : 'Download & Play MP4'}
                  </button>
                </div>
              )}
          </section>

          {/* Add Song to Queue */}
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-5">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-semibold">
                Add to Queue
              </span>

              <div className="inline-flex rounded-lg bg-zinc-900 p-0.5 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setAddMode('youtube')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    addMode === 'youtube'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5 text-red-500" />
                  YouTube
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('local')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    addMode === 'local'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <FileVideo className="w-3.5 h-3.5 text-red-400" />
                  Local Video
                </button>
              </div>
            </div>

            {addMode === 'youtube' ? (
              <div className="space-y-3">
                {/* Primary Smart Suggestor Inputs: Singer Name + Song Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    ref={singerInputRef}
                    type="text"
                    placeholder="Singer name *"
                    value={ytSinger}
                    onChange={(e) => setYtSinger(e.target.value)}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                  />
                  <div className="relative">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Song name / artist for suggestions..."
                      value={ytSongQuery}
                      onChange={(e) => setYtSongQuery(e.target.value)}
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 pl-9 pr-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                    />
                  </div>
                </div>

                {/* Hot-Call Default Match */}
                {matchedQuickDefault && (
                  <div className="rounded-xl bg-emerald-950/35 border border-emerald-700/50 p-2.5 flex items-center gap-2.5">
                    <img
                      src={matchedQuickDefault.thumbnailUrl}
                      alt=""
                      className="w-14 h-9 object-cover rounded bg-zinc-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                        Saved Default Match
                      </p>
                      <p className="text-xs font-medium text-white truncate">
                        {matchedQuickDefault.videoTitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={ytAdding || !isSupabaseConfigured}
                      onClick={() =>
                        handleSelectSuggestedTrack({
                          videoId: matchedQuickDefault.videoId,
                          title: matchedQuickDefault.videoTitle,
                          channelTitle: matchedQuickDefault.channelTitle,
                          thumbnailUrl: matchedQuickDefault.thumbnailUrl,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer shrink-0"
                    >
                      + Add Default
                    </button>
                  </div>
                )}

                {/* Live Karaoke Suggestions */}
                {ytSearchStatus === 'loading' && (
                  <div className="flex items-center gap-2 py-2.5 px-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
                    Finding karaoke versions for &ldquo;{ytSongQuery}&rdquo;...
                  </div>
                )}

                {ytSearchStatus === 'ok' && ytSuggestions.length > 0 && (
                  <div className="space-y-1.5">
                    {ytSuggestions.map((res) => (
                      <div
                        key={res.videoId}
                        className="flex items-center gap-2 p-2 rounded-xl bg-zinc-900/70 border border-zinc-800 hover:border-red-500/40 transition-colors"
                      >
                        <img
                          src={res.thumbnailUrl}
                          alt=""
                          className="w-16 h-10 object-cover rounded bg-zinc-950 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white line-clamp-1">{res.title}</p>
                          <p className="text-[11px] text-zinc-500 truncate">{res.channelTitle}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ videoId: res.videoId, title: res.title })}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 cursor-pointer shrink-0"
                          title="Muted Preview"
                        >
                          <VolumeX className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={ytAdding || !isSupabaseConfigured}
                          onClick={() => handleSelectSuggestedTrack(res)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {ytSearchStatus === 'no_key' && ytSongQuery.trim().length >= 3 && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-900/60 border border-zinc-800 px-3 py-2 text-xs text-zinc-400">
                    <span>No YouTube API key set — search manually and paste URL below.</span>
                    <a
                      href={buildYouTubeSearchUrl(ytSongQuery, '')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 shrink-0"
                    >
                      Search YouTube
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {/* Manual YouTube URL / Download Fallback */}
                <form onSubmit={handleAddYouTube} className="pt-2 border-t border-zinc-800/70 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Or paste YouTube URL / Video ID"
                      value={ytUrl}
                      onChange={(e) => setYtUrl(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                    />
                    <input
                      type="text"
                      placeholder="Artist / Title override (optional)"
                      value={ytTitleOverride}
                      onChange={(e) => setYtTitleOverride(e.target.value)}
                      className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                    />
                  </div>
                  {ytError && <p className="text-xs text-red-400">{ytError}</p>}
                  {ytUrl.trim() && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={ytAdding || !isSupabaseConfigured}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-red-500" />
                        {ytAdding ? 'Adding...' : 'Add URL'}
                      </button>
                      <button
                        type="button"
                        disabled={ytAdding || !isSupabaseConfigured}
                        onClick={handleDownloadAndAddYouTube}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                        title="Download video via yt-dlp and queue as a local MP4"
                      >
                        {ytAdding ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {ytAdding ? 'Downloading...' : 'Download & Queue (MP4)'}
                      </button>
                    </div>
                  )}
                </form>
              </div>
            ) : (
              <form onSubmit={handleAddLocal} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Singer name *"
                    value={localSinger}
                    onChange={(e) => setLocalSinger(e.target.value)}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                  />
                  <input
                    type="text"
                    placeholder="Song title"
                    value={localTitle}
                    onChange={(e) => setLocalTitle(e.target.value)}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                  />
                  <input
                    type="text"
                    placeholder="Artist (optional)"
                    value={localArtist}
                    onChange={(e) => setLocalArtist(e.target.value)}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={localFileRef}
                    type="file"
                    accept="video/mp4,video/webm,.mp4,.webm"
                    onChange={handleLocalFileChange}
                    className="text-xs text-zinc-400 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border file:border-zinc-700 file:bg-zinc-900 file:text-xs file:font-medium file:text-white hover:file:bg-zinc-800 file:cursor-pointer"
                  />
                  <button
                    type="submit"
                    disabled={localAdding || !isSupabaseConfigured}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-red-500" />
                    {localAdding ? 'Adding...' : 'Add Local Video'}
                  </button>
                </div>
                {localError && <p className="text-xs text-red-400">{localError}</p>}
              </form>
            )}
            <div className="mt-4 pt-4 border-t border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                  Hot-Call Saved Versions ({defaultsList.length})
                </span>
                <span className="text-[11px] text-zinc-500">
                  Click a song to load its saved version
                </span>
              </div>

              {defaultsList.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No defaults saved yet. Open{' '}
                  <button
                    type="button"
                    onClick={openPerfectSelectorWindow}
                    className="text-red-400 hover:underline cursor-pointer"
                  >
                    Perfect Selector
                  </button>{' '}
                  to swipe &amp; save your pre-requested songs.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {defaultsList.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!isSupabaseConfigured}
                      onClick={() => {
                        setAddMode('youtube');
                        setYtSongQuery(item.songTitle);
                        setYtUrl(`https://www.youtube.com/watch?v=${item.videoId}`);
                        setYtTitleOverride(item.songTitle);
                        setYtArtistOverride(item.artist);
                        setYtError(null);
                        singerInputRef.current?.focus();
                      }}
                      className="flex items-center justify-between gap-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-600/50 px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{item.songTitle}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{item.artist}</p>
                      </div>
                      <span className="text-[10px] font-semibold text-emerald-400 uppercase shrink-0">
                        Load
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Event Branding & Party Message */}
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-red-500" />
              <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-semibold">
                Event Branding &amp; Party Message
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Venue / Host / Event Name
                </label>
                <input
                  type="text"
                  value={branding.eventHeader}
                  onChange={(e) => updateText({ eventHeader: e.target.value })}
                  placeholder="e.g. Rooftop Lounge • Hosted by Alex"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Custom Party / Birthday Message
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={branding.customMessage}
                    onChange={(e) => updateText({ customMessage: e.target.value })}
                    placeholder="e.g. Happy 30th Birthday Maya!"
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
                  />
                  {branding.customMessage && (
                    <button
                      type="button"
                      onClick={() => updateText({ customMessage: '' })}
                      className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                      title="Clear message"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-900/70 border border-zinc-800/80 px-3 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {backgroundUrl ? (
                    <img
                      src={backgroundUrl}
                      alt=""
                      className="w-10 h-8 rounded object-cover border border-zinc-700 shrink-0"
                    />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-zinc-500 shrink-0" />
                  )}
                  <span className="text-xs text-zinc-300 truncate">Background Image</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-white cursor-pointer"
                  >
                    {backgroundUrl ? 'Change' : 'Upload'}
                  </button>
                  {backgroundUrl && (
                    <button
                      type="button"
                      onClick={() => setImage('background', null)}
                      className="p-1 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                      title="Remove background image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setImage('background', f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-900/70 border border-zinc-800/80 px-3 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {featureUrl ? (
                    <img
                      src={featureUrl}
                      alt=""
                      className="w-10 h-8 rounded object-cover border border-zinc-700 shrink-0"
                    />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-zinc-500 shrink-0" />
                  )}
                  <span className="text-xs text-zinc-300 truncate">Party / Feature Image</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => featureFileRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-white cursor-pointer"
                  >
                    {featureUrl ? 'Change' : 'Upload'}
                  </button>
                  {featureUrl && (
                    <button
                      type="button"
                      onClick={() => setImage('feature', null)}
                      className="p-1 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                      title="Remove party image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <input
                  ref={featureFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setImage('feature', f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right Persistent Sidebar: Winamp-style Playlist Queue */}
        <aside className="lg:col-span-4 lg:sticky lg:top-[68px]">
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-4 flex flex-col lg:max-h-[calc(100dvh-5.5rem)]">
            <div className="flex items-center justify-between mb-3 shrink-0">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-red-500" />
                <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-semibold">
                  Playlist Queue ({queuedItems.length})
                </span>
              </div>
              {playedCount > 0 && (
                <button
                  type="button"
                  onClick={clearPlayedItems}
                  className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title="Remove completed & skipped songs from playlist"
                >
                  Clear Played ({playedCount})
                </button>
              )}
            </div>

            {loading ? (
              <p className="text-xs text-zinc-500 py-6 text-center">Loading queue...</p>
            ) : queuedItems.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                No songs in the playlist.
              </p>
            ) : (
              <div className="space-y-2 overflow-y-auto pr-1 flex-1">
                {queuedItems.map((item, idx) => {
                  const isCurrent = currentItem?.id === item.id;
                  const isNext = nextItem?.id === item.id;

                  return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 border transition-colors ${
                      isCurrent
                        ? 'bg-red-950/25 border-red-500/50'
                        : 'bg-zinc-900/70 border-zinc-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`text-xs font-mono w-5 text-center shrink-0 ${
                          isCurrent ? 'text-red-400 font-bold' : 'text-zinc-500'
                        }`}
                      >
                        {isCurrent ? '▶' : idx + 1}
                      </span>

                      {item.artwork_url ? (
                        <img
                          src={item.artwork_url}
                          alt=""
                          className="w-12 h-9 object-cover rounded-lg bg-zinc-900 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                          <FileVideo className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {isCurrent && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-600 text-white font-semibold uppercase">
                              Now Playing
                            </span>
                          )}
                          {!isCurrent && isNext && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-600/25 border border-red-500/40 text-red-300 font-semibold uppercase">
                              Next Up
                            </span>
                          )}
                          <span className="text-xs font-semibold text-red-400 truncate">
                            {item.singer_name}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 uppercase">
                            {item.source_type}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-white truncate">{item.song_title}</p>
                        {item.artist && (
                          <p className="text-[11px] text-zinc-400 truncate">{item.artist}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.source_type === 'youtube' && item.youtube_video_id && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                videoId: item.youtube_video_id!,
                                title: item.song_title,
                              })
                            }
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Muted Preview (no speaker audio)"
                            aria-label="Muted Preview"
                          >
                            <VolumeX className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === item.id}
                            onClick={() =>
                              handleDownloadAndConvertItem(item.id, item.youtube_video_id!)
                            }
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
                            title="Download MP4 locally via yt-dlp"
                            aria-label="Download MP4"
                          >
                            {downloadingId === item.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-red-400" />
                            ) : (
                              <Download className="w-4 h-4" />
                            )}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => startQueueItem(item.id)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isCurrent
                            ? 'text-red-300 bg-red-600/20'
                            : 'text-red-400 hover:text-white hover:bg-red-600/30'
                        }`}
                        title="Play Now"
                        aria-label="Play Now"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveQueueItem(item.id, 'up')}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title="Move Up"
                        aria-label="Move Up"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queuedItems.length - 1}
                        onClick={() => moveQueueItem(item.id, 'down')}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title="Move Down"
                        aria-label="Move Down"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQueueItem(item.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                        title="Remove"
                        aria-label="Remove"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </main>

      <QrCodeModal open={qrOpen} onClose={() => setQrOpen(false)} />
      <YouTubePreviewModal
        videoId={previewTarget?.videoId ?? null}
        title={previewTarget?.title}
        onClose={() => setPreviewTarget(null)}
        onLaunchProjectorWindow={(vid) => {
          window.open(`https://www.youtube.com/watch?v=${vid}`, '_blank', 'noopener');
        }}
      />
    </div>
  );
}
