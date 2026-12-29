import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Link2,
  Mic2,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { YouTubePlayer } from '../components/YouTubePlayer';
import presetSongsData from '../data/presetSongs.json';
import { useDefaultVersions } from '../lib/defaultVersionsStore';
import { buildYouTubeSearchUrl, extractYouTubeId, fetchYouTubeOEmbed, getYouTubeThumbnailUrl } from '../lib/youtube';

interface PresetOption {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
}

interface PresetSong {
  id: string;
  songTitle: string;
  artist: string;
  tag: string;
  options: PresetOption[];
}

const PRESET_SONGS = presetSongsData as PresetSong[];

export function PerfectVersionSelector() {
  const { defaults, defaultsList, saveDefaultVersion } = useDefaultVersions();

  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');
  const [songIdx, setSongIdx] = useState(0);
  const [optionIdx, setOptionIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [manualUrl, setManualUrl] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Swipe gesture state
  const [dragX, setDragX] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  const visibleSongs =
    filterMode === 'pending'
      ? PRESET_SONGS.filter((s) => !defaults[s.id])
      : PRESET_SONGS;

  const safeSongIdx = visibleSongs.length > 0 ? Math.min(songIdx, visibleSongs.length - 1) : 0;
  const currentSong = visibleSongs[safeSongIdx] || null;
  const currentOption = currentSong?.options[optionIdx] || null;
  const savedForCurrent = currentSong ? defaults[currentSong.id] : undefined;

  function showToast(msg: string) {
    setFeedbackBanner(msg);
    setTimeout(() => setFeedbackBanner(null), 2000);
  }

  function handleYes() {
    if (!currentSong || !currentOption) return;
    saveDefaultVersion({
      id: currentSong.id,
      songTitle: currentSong.songTitle,
      artist: currentSong.artist,
      tag: currentSong.tag,
      videoId: currentOption.videoId,
      videoTitle: currentOption.title,
      channelTitle: currentOption.channelTitle,
      thumbnailUrl: currentOption.thumbnailUrl,
    });
    showToast(`Saved default for "${currentSong.songTitle}"`);
    setOptionIdx(0);
    setManualUrl('');
    setManualError(null);
    if (filterMode === 'all' && safeSongIdx < visibleSongs.length - 1) {
      setSongIdx((i) => i + 1);
    }
  }

  function handleNo() {
    if (!currentSong) return;
    setOptionIdx((i) => i + 1);
  }

  async function handleManualSave() {
    if (!currentSong) return;
    setManualError(null);
    const videoId = extractYouTubeId(manualUrl);
    if (!videoId) {
      setManualError('Enter a valid YouTube URL or 11-character video ID.');
      return;
    }
    const oembed = await fetchYouTubeOEmbed(videoId);
    saveDefaultVersion({
      id: currentSong.id,
      songTitle: currentSong.songTitle,
      artist: currentSong.artist,
      tag: currentSong.tag,
      videoId,
      videoTitle: oembed?.title || `${currentSong.songTitle} Karaoke`,
      channelTitle: oembed?.authorName || 'Custom YouTube',
      thumbnailUrl: oembed?.thumbnailUrl || getYouTubeThumbnailUrl(videoId),
    });
    showToast(`Saved custom default for "${currentSong.songTitle}"`);
    setManualUrl('');
    setOptionIdx(0);
    if (filterMode === 'all' && safeSongIdx < visibleSongs.length - 1) {
      setSongIdx((i) => i + 1);
    }
  }

  // Keyboard shortcuts: Left Arrow = Yes, Right Arrow = No
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleYes();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, input, a, iframe')) return;
    dragStartRef.current = e.clientX;
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStartRef.current === null) return;
    setDragX(e.clientX - dragStartRef.current);
  }

  function onPointerUp() {
    if (dragStartRef.current === null) return;
    if (dragX < -70) {
      handleYes();
    } else if (dragX > 70) {
      handleNo();
    }
    dragStartRef.current = null;
    setDragX(0);
  }

  const swipeIntent = dragX < -45 ? 'yes' : dragX > 45 ? 'no' : null;

  return (
    <div className="min-h-dvh bg-[#08080a] text-zinc-100 px-4 py-6 select-none">
      <div className="max-w-lg mx-auto space-y-4">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Perfect Version Selector</h1>
              <p className="text-xs text-zinc-400">
                {defaultsList.length} / {PRESET_SONGS.length} default versions saved
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFilterMode((m) => (m === 'pending' ? 'all' : 'pending'));
                setSongIdx(0);
                setOptionIdx(0);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              {filterMode === 'pending' ? 'Show All' : 'Pending Only'}
            </button>
            <a
              href="/"
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300"
            >
              Dashboard
            </a>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
          <div
            className="h-full bg-red-600 transition-all duration-300"
            style={{ width: `${(defaultsList.length / PRESET_SONGS.length) * 100}%` }}
          />
        </div>

        {feedbackBanner && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-700/60 px-3.5 py-2 text-xs text-emerald-300 text-center font-medium">
            {feedbackBanner}
          </div>
        )}

        {/* Main Swipe Card */}
        {!currentSong ? (
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-8 text-center space-y-4">
            <Mic2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <h2 className="text-lg font-semibold text-white">All {PRESET_SONGS.length} Songs Set!</h2>
            <p className="text-xs text-zinc-400">
              Every pre-requested song has a saved Hot-Call default version ready on the Operator Dashboard.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setSongIdx(0);
                setOptionIdx(0);
              }}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-white cursor-pointer"
            >
              Review All Songs
            </button>
          </div>
        ) : (
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{
              transform: `translateX(${dragX}px) rotate(${dragX * 0.03}deg)`,
              transition: dragStartRef.current === null ? 'transform 200ms ease' : 'none',
            }}
            className={`relative rounded-2xl bg-zinc-950 border p-4 space-y-4 shadow-2xl touch-pan-y ${
              swipeIntent === 'yes'
                ? 'border-emerald-500/80'
                : swipeIntent === 'no'
                  ? 'border-red-500/80'
                  : 'border-zinc-800/90'
            }`}
          >
            {/* Swipe Overlay Pill */}
            {swipeIntent && (
              <div
                className={`absolute top-4 right-4 z-20 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                  swipeIntent === 'yes'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-red-600 text-white'
                }`}
              >
                {swipeIntent === 'yes' ? 'Yes — Save Default' : 'No — Next Option'}
              </div>
            )}

            {/* Song Info & Nav */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[11px] font-mono text-zinc-500">
                    Song {safeSongIdx + 1} / {visibleSongs.length}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-red-600/20 border border-red-500/30 text-[10px] font-semibold text-red-300 uppercase">
                    {currentSong.tag}
                  </span>
                  {savedForCurrent && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold uppercase">
                      <Check className="w-3 h-3" />
                      Saved
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold text-white truncate">
                  {currentSong.songTitle}
                </h2>
                <p className="text-xs text-zinc-400 truncate">{currentSong.artist}</p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={safeSongIdx === 0}
                  onClick={() => {
                    setSongIdx((i) => Math.max(0, i - 1));
                    setOptionIdx(0);
                  }}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 disabled:opacity-30 cursor-pointer"
                  title="Previous song"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={safeSongIdx >= visibleSongs.length - 1}
                  onClick={() => {
                    setSongIdx((i) => Math.min(visibleSongs.length - 1, i + 1));
                    setOptionIdx(0);
                  }}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 disabled:opacity-30 cursor-pointer"
                  title="Next song"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {currentOption ? (
              <>
                {/* Option Header + Audio Toggle */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-400">
                    Option <strong className="text-white">{optionIdx + 1}</strong> of{' '}
                    {currentSong.options.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                      muted
                        ? 'bg-zinc-900 border-zinc-800 text-zinc-300'
                        : 'bg-emerald-950/60 border-emerald-700/50 text-emerald-300'
                    }`}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {muted ? 'Muted (Tap to Unmute)' : 'Sound On'}
                  </button>
                </div>

                {/* Inline Video Player */}
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-zinc-800">
                  <YouTubePlayer
                    videoId={currentOption.videoId}
                    playing={true}
                    muted={muted}
                    onEnded={() => {}}
                  />
                </div>

                <div className="px-1">
                  <p className="text-xs font-medium text-white line-clamp-1">
                    {currentOption.title}
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {currentOption.channelTitle}
                  </p>
                </div>

                {/* Swipe / Tap Controls: Left = Yes, Right = No */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleYes}
                    className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Yes (Save)
                  </button>
                  <button
                    type="button"
                    onClick={handleNo}
                    className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-sm font-semibold text-red-400 transition-colors cursor-pointer"
                  >
                    No (Next)
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-center text-[11px] text-zinc-500">
                  Swipe card left for <strong className="text-emerald-400">Yes</strong>, right for{' '}
                  <strong className="text-red-400">No</strong> (or use ← / → arrow keys)
                </p>
              </>
            ) : (
              /* Exhausted all 4 options */
              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-3 text-center">
                <X className="w-7 h-7 text-zinc-500 mx-auto" />
                <p className="text-sm font-medium text-white">No more preset options</p>
                <p className="text-xs text-zinc-400">
                  Restart the 4 options or paste your preferred YouTube karaoke link below.
                </p>

                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOptionIdx(0)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart 4 Options
                  </button>
                  <a
                    href={buildYouTubeSearchUrl(currentSong.songTitle, currentSong.artist)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
                  >
                    Search YouTube
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="flex items-center gap-1.5 pt-2">
                  <div className="relative flex-1">
                    <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      placeholder="Paste YouTube URL..."
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-8 pr-2.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/60"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleManualSave}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                </div>
                {manualError && <p className="text-[11px] text-red-400">{manualError}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
