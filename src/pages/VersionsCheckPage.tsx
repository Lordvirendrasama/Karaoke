import { useState } from 'react';
import {
  Check,
  ExternalLink,
  FileVideo,
  Link2,
  Loader2,
  Mic2,
  RefreshCw,
  Search,
  VolumeX,
} from 'lucide-react';
import { YouTubePlayer } from '../components/YouTubePlayer';
import type { QueueItemRow } from '../lib/database.types';
import { useKaraokeSync } from '../lib/sync';
import {
  buildYouTubeSearchUrl,
  extractYouTubeId,
  fetchYouTubeOEmbed,
  getYouTubeThumbnailUrl,
  searchYouTubeKaraoke,
  type YouTubeSearchResult,
} from '../lib/youtube';

interface VersionCardProps {
  item: QueueItemRow;
  index: number;
  isCurrent: boolean;
  isNext: boolean;
  onReplace: (
    id: string,
    next: { youtube_video_id: string; youtube_url: string; artwork_url: string | null }
  ) => Promise<void>;
}

function VersionCard({ item, index, isCurrent, isNext, onReplace }: VersionCardProps) {
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justReplaced, setJustReplaced] = useState(false);

  async function handleFindAlternatives() {
    if (suggestionsOpen && results.length > 0) {
      setSuggestionsOpen(false);
      return;
    }

    setSuggestionsOpen(true);
    setLoadingSearch(true);
    setSearchMessage(null);

    const res = await searchYouTubeKaraoke(item.song_title, item.artist);
    setLoadingSearch(false);

    if (res.status === 'no_key') {
      setSearchMessage('No YouTube API key configured. Use Search YouTube or paste a URL below.');
    } else if (res.status === 'error') {
      setSearchMessage(res.errorMessage || 'Could not load suggestions. Use manual fallback below.');
    } else if (res.results.length === 0) {
      setSearchMessage('No alternative embeddable versions found.');
    }
    setResults(res.results);
  }

  async function handlePickSuggestion(res: YouTubeSearchResult) {
    setSaving(true);
    try {
      await onReplace(item.id, {
        youtube_video_id: res.videoId,
        youtube_url: `https://www.youtube.com/watch?v=${res.videoId}`,
        artwork_url: res.thumbnailUrl,
      });
      setPreviewVideoId(null);
      setSuggestionsOpen(false);
      setJustReplaced(true);
      setTimeout(() => setJustReplaced(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  async function handleManualReplace() {
    setManualError(null);
    const videoId = extractYouTubeId(manualUrl);
    if (!videoId) {
      setManualError('Enter a valid YouTube URL or 11-character ID.');
      return;
    }

    setSaving(true);
    try {
      const oembed = await fetchYouTubeOEmbed(videoId);
      await onReplace(item.id, {
        youtube_video_id: videoId,
        youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
        artwork_url: oembed?.thumbnailUrl || getYouTubeThumbnailUrl(videoId),
      });
      setManualUrl('');
      setPreviewVideoId(null);
      setSuggestionsOpen(false);
      setJustReplaced(true);
      setTimeout(() => setJustReplaced(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        isCurrent
          ? 'bg-red-950/20 border-red-500/50'
          : 'bg-zinc-950 border-zinc-800/80'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {item.artwork_url ? (
            <img
              src={item.artwork_url}
              alt=""
              className="w-16 h-11 object-cover rounded-lg bg-zinc-900 border border-zinc-800 shrink-0"
            />
          ) : (
            <div className="w-16 h-11 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              <FileVideo className="w-5 h-5 text-zinc-500" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
              <span className="text-[11px] font-mono text-zinc-500">#{index + 1}</span>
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
            </div>
            <h2 className="text-sm font-semibold text-white truncate">{item.song_title}</h2>
            <p className="text-xs text-zinc-400 truncate">
              {item.artist || item.source_type.toUpperCase()}
            </p>
          </div>
        </div>

        {justReplaced && (
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium shrink-0">
            <Check className="w-3.5 h-3.5" />
            Updated
          </span>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {item.source_type === 'youtube' && item.youtube_video_id && (
          <button
            type="button"
            onClick={() =>
              setPreviewVideoId((prev) =>
                prev === item.youtube_video_id ? null : item.youtube_video_id!
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-emerald-300 transition-colors cursor-pointer"
          >
            <VolumeX className="w-3.5 h-3.5" />
            {previewVideoId === item.youtube_video_id ? 'Hide Preview' : 'Check Loaded Version'}
          </button>
        )}

        <button
          type="button"
          onClick={handleFindAlternatives}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/35 text-xs font-medium text-red-200 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {suggestionsOpen ? 'Hide Suggestions' : 'Swap / Smart Suggestions'}
        </button>
      </div>

      {/* Inline Muted Preview */}
      {previewVideoId && (
        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-zinc-800">
          <YouTubePlayer
            videoId={previewVideoId}
            playing={true}
            muted={true}
            onEnded={() => {}}
          />
        </div>
      )}

      {/* Smart Suggestions + Manual Replace */}
      {suggestionsOpen && (
        <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400 font-medium">
              <Search className="w-3 h-3 text-red-500" />
              Alternative Versions
            </span>
            <a
              href={buildYouTubeSearchUrl(item.song_title, item.artist)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
            >
              Search YouTube
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {loadingSearch && (
            <div className="flex items-center gap-2 py-2.5 text-xs text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
              Finding karaoke versions...
            </div>
          )}

          {searchMessage && (
            <p className="text-[11px] text-zinc-400 bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2">
              {searchMessage}
            </p>
          )}

          {results.length > 0 && (
            <div className="space-y-1.5">
              {results.map((res) => (
                <div
                  key={res.videoId}
                  className="flex items-center gap-2 p-2 rounded-xl bg-zinc-900/80 border border-zinc-800"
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
                    onClick={() =>
                      setPreviewVideoId((prev) => (prev === res.videoId ? null : res.videoId))
                    }
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 cursor-pointer shrink-0"
                    title="Preview muted"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handlePickSuggestion(res)}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Manual URL Replace */}
          <div className="flex items-center gap-1.5 pt-1">
            <div className="relative flex-1">
              <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="Paste YouTube URL to replace..."
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 pl-8 pr-2.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/60"
              />
            </div>
            <button
              type="button"
              disabled={saving || !manualUrl.trim()}
              onClick={handleManualReplace}
              className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-white cursor-pointer shrink-0"
            >
              Replace
            </button>
          </div>
          {manualError && <p className="text-[11px] text-red-400">{manualError}</p>}
        </div>
      )}
    </div>
  );
}

export function VersionsCheckPage() {
  const { queuedItems, currentItem, nextItem, loading, replaceQueueItemVersion } = useKaraokeSync();

  return (
    <div className="min-h-dvh bg-[#08080a] text-zinc-100 px-4 py-6">
      <div className="max-w-lg mx-auto space-y-5">
        <header className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center shrink-0">
            <Mic2 className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Check &amp; Swap Versions</h1>
            <p className="text-xs text-zinc-400">
              Preview loaded karaoke tracks and swap bad versions from your phone.
            </p>
          </div>
        </header>

        {loading ? (
          <div className="py-12 text-center text-sm text-zinc-400">Loading playlist...</div>
        ) : queuedItems.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-8 text-center text-sm text-zinc-400">
            No songs in the playlist yet.
          </div>
        ) : (
          <div className="space-y-3">
            {queuedItems.map((item, idx) => (
              <VersionCard
                key={item.id}
                item={item}
                index={idx}
                isCurrent={currentItem?.id === item.id}
                isNext={nextItem?.id === item.id}
                onReplace={replaceQueueItemVersion}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
