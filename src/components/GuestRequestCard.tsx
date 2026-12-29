import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ExternalLink,
  FileVideo,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  VolumeX,
} from 'lucide-react';
import type { GuestRequestRow } from '../lib/database.types';
import { useDefaultVersions } from '../lib/defaultVersionsStore';
import { saveLocalVideoFile } from '../lib/localVideoStore';
import type { AddQueueItemInput } from '../lib/sync';
import {
  buildYouTubeSearchUrl,
  extractYouTubeId,
  fetchYouTubeOEmbed,
  getYouTubeThumbnailUrl,
  searchYouTubeKaraoke,
  type YouTubeSearchResult,
} from '../lib/youtube';

interface GuestRequestCardProps {
  request: GuestRequestRow;
  onAssign: (requestId: string, queueItem: AddQueueItemInput) => Promise<void>;
  onReject: (requestId: string) => Promise<void>;
  onPreviewVideo?: (videoId: string, title: string) => void;
}

export function GuestRequestCard({
  request,
  onAssign,
  onReject,
  onPreviewVideo,
}: GuestRequestCardProps) {
  const { findMatchingDefault } = useDefaultVersions();
  const matchedDefault = findMatchingDefault(request.song_title);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<'loading' | 'ok' | 'no_key' | 'error'>('loading');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editedSinger, setEditedSinger] = useState(request.guest_name);
  const [editedTitle, setEditedTitle] = useState(request.song_title);
  const [editedArtist, setEditedArtist] = useState(request.artist);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualUrlInputRef = useRef<HTMLInputElement | null>(null);

  const runSearch = useCallback((title: string, artist: string) => {
    let cancelled = false;
    setSearchStatus('loading');
    setSearchError(null);

    searchYouTubeKaraoke(title, artist).then((res) => {
      if (cancelled) return;
      setResults(res.results);
      setSearchStatus(res.status);
      if (res.errorMessage) {
        setSearchError(res.errorMessage);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return runSearch(request.song_title, request.artist);
  }, [request.id, request.song_title, request.artist, runSearch]);

  async function handleSelectYouTubeResult(result: YouTubeSearchResult) {
    setBusy(true);
    try {
      await onAssign(request.id, {
        singer_name: editedSinger.trim() || request.guest_name,
        song_title: editedTitle.trim() || request.song_title,
        artist: editedArtist.trim(),
        source_type: 'youtube',
        youtube_video_id: result.videoId,
        youtube_url: `https://www.youtube.com/watch?v=${result.videoId}`,
        artwork_url: result.thumbnailUrl,
      });
    } finally {
      setBusy(false);
    }
  }

  function handleLoadSuggestionForEdit(result: YouTubeSearchResult) {
    setManualUrl(`https://www.youtube.com/watch?v=${result.videoId}`);
    setEditing(true);
    manualUrlInputRef.current?.focus();
  }

  async function handleManualUrlAssign() {
    setManualError(null);
    const videoId = extractYouTubeId(manualUrl);
    if (!videoId) {
      setManualError('Enter a valid YouTube URL or 11-character video ID.');
      return;
    }

    setBusy(true);
    try {
      const oembed = await fetchYouTubeOEmbed(videoId);
      await onAssign(request.id, {
        singer_name: editedSinger.trim() || request.guest_name,
        song_title: editedTitle.trim() || request.song_title,
        artist: editedArtist.trim(),
        source_type: 'youtube',
        youtube_video_id: videoId,
        youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
        artwork_url: oembed?.thumbnailUrl || getYouTubeThumbnailUrl(videoId),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleLocalFilePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setBusy(true);
    try {
      const localFileId = await saveLocalVideoFile(file);
      await onAssign(request.id, {
        singer_name: editedSinger.trim() || request.guest_name,
        song_title: editedTitle.trim() || request.song_title,
        artist: editedArtist.trim(),
        source_type: 'local',
        local_file_id: localFileId,
        local_file_name: file.name,
      });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const youtubeSearchUrl = buildYouTubeSearchUrl(editedTitle, editedArtist);

  return (
    <div className="rounded-xl bg-zinc-900/70 border border-zinc-800/90 p-4 space-y-3">
      {/* Request Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs text-red-400 font-medium mb-0.5">
            <User className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{editedSinger}</span>
          </div>
          <h3 className="text-sm font-semibold text-white truncate">{editedTitle}</h3>
          {editedArtist && (
            <p className="text-xs text-zinc-400 truncate">{editedArtist}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing((v) => !v)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              editing
                ? 'text-white bg-zinc-800'
                : 'text-zinc-500 hover:text-white hover:bg-zinc-800'
            }`}
            title="Edit request details"
            aria-label="Edit request details"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onReject(request.id)}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Dismiss request"
            aria-label="Dismiss request"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {editing && (
        <div className="rounded-lg bg-zinc-950/70 border border-zinc-800/80 p-2.5 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={editedSinger}
              onChange={(e) => setEditedSinger(e.target.value)}
              placeholder="Singer name"
              className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500/60"
            />
            <input
              type="text"
              value={editedTitle}
              onChange={(e) => setEditedTitle(e.target.value)}
              placeholder="Song title"
              className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500/60"
            />
            <input
              type="text"
              value={editedArtist}
              onChange={(e) => setEditedArtist(e.target.value)}
              placeholder="Artist"
              className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500/60"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => runSearch(editedTitle, editedArtist)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-white transition-colors cursor-pointer"
            >
              <Search className="w-3 h-3 text-red-400" />
              Re-search YouTube
            </button>
          </div>
        </div>
      )}

      {/* Saved Hot-Call Default Version Match */}
      {matchedDefault && (
        <div className="rounded-lg bg-emerald-950/35 border border-emerald-700/50 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
            <span>Saved Default Version</span>
            {matchedDefault.tag && <span>{matchedDefault.tag}</span>}
          </div>
          <div className="flex items-center gap-2.5">
            <img
              src={matchedDefault.thumbnailUrl}
              alt=""
              className="w-16 h-10 object-cover rounded bg-zinc-900 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white line-clamp-1">
                {matchedDefault.videoTitle}
              </p>
              <p className="text-[11px] text-zinc-400 truncate">{matchedDefault.channelTitle}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                handleSelectYouTubeResult({
                  videoId: matchedDefault.videoId,
                  title: matchedDefault.videoTitle,
                  channelTitle: matchedDefault.channelTitle,
                  thumbnailUrl: matchedDefault.thumbnailUrl,
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-semibold text-white cursor-pointer shrink-0"
            >
              Hot Call
            </button>
          </div>
        </div>
      )}

      {/* Smart Karaoke Lookup Results */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400 font-medium">
            <Search className="w-3 h-3 text-red-500" />
            Smart Karaoke Lookup
          </span>
          <a
            href={youtubeSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
          >
            Search YouTube
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {searchStatus === 'loading' && (
          <div className="flex items-center gap-2 py-3 px-3 rounded-lg bg-zinc-950/60 border border-zinc-800/70 text-xs text-zinc-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
            Searching &ldquo;{request.song_title} {request.artist} karaoke&rdquo;...
          </div>
        )}

        {searchStatus === 'ok' && results.length > 0 && (
          <div className="space-y-1.5">
            {results.map((result) => (
              <div
                key={result.videoId}
                className="flex items-center gap-2 p-2 rounded-lg bg-zinc-950/80 border border-zinc-800/80 hover:border-red-500/40 transition-all"
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectYouTubeResult(result)}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer group disabled:opacity-50"
                >
                  <img
                    src={result.thumbnailUrl}
                    alt=""
                    className="w-16 h-10 object-cover rounded bg-zinc-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-zinc-100 line-clamp-1 group-hover:text-white">
                      {result.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">{result.channelTitle}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 opacity-85 group-hover:opacity-100 shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </span>
                </button>
                {onPreviewVideo && (
                  <button
                    type="button"
                    onClick={() => onPreviewVideo(result.videoId, result.title)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                    title="Muted Preview (no speaker audio)"
                    aria-label="Muted Preview"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleLoadSuggestionForEdit(result)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                  title="Edit before adding"
                  aria-label="Edit before adding"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {searchStatus === 'ok' && results.length === 0 && (
          <p className="text-xs text-zinc-500 bg-zinc-950/50 border border-zinc-800/60 rounded-lg px-3 py-2">
            No embeddable karaoke results found. Use manual URL or local file below.
          </p>
        )}

        {searchStatus === 'no_key' && (
          <p className="text-[11px] text-zinc-400 bg-zinc-950/50 border border-zinc-800/60 rounded-lg px-3 py-2 leading-relaxed">
            No <code className="font-mono text-zinc-300">VITE_YOUTUBE_API_KEY</code> configured.
            Click <strong className="text-zinc-300">Search YouTube</strong> above and paste a URL below, or pick a local video.
          </p>
        )}

        {searchStatus === 'error' && (
          <p className="text-[11px] text-amber-400/90 bg-amber-950/30 border border-amber-900/40 rounded-lg px-3 py-2">
            Auto-search unavailable ({searchError || 'error'}). Use manual fallback below.
          </p>
        )}
      </div>

      {/* Manual Fallback: Paste YouTube URL or Pick Local File */}
      <div className="pt-1 border-t border-zinc-800/70 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              ref={manualUrlInputRef}
              type="text"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="Paste YouTube URL or ID..."
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/60"
            />
          </div>
          <button
            type="button"
            disabled={busy || !manualUrl.trim()}
            onClick={handleManualUrlAssign}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-white transition-colors cursor-pointer shrink-0"
          >
            Assign
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-200 transition-colors cursor-pointer shrink-0"
            title="Pick local MP4/WebM file"
          >
            <FileVideo className="w-3.5 h-3.5" />
            Local
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,.mp4,.webm"
            onChange={handleLocalFilePick}
            className="hidden"
          />
        </div>
        {manualError && <p className="text-[11px] text-red-400">{manualError}</p>}
      </div>
    </div>
  );
}
