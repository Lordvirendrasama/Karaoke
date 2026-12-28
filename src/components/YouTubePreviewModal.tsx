import { useState } from 'react';
import { ExternalLink, VolumeX, X } from 'lucide-react';
import { YouTubePlayer } from './YouTubePlayer';

interface YouTubePreviewModalProps {
  videoId: string | null;
  title?: string;
  onClose: () => void;
  onLaunchProjectorWindow: (videoId: string) => void;
}

export function YouTubePreviewModal({
  videoId,
  title,
  onClose,
  onLaunchProjectorWindow,
}: YouTubePreviewModalProps) {
  const [blockedReason, setBlockedReason] = useState<string | null>(null);

  if (!videoId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-zinc-950 border border-zinc-800 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-[11px] font-medium text-emerald-300 shrink-0">
              <VolumeX className="w-3.5 h-3.5" />
              Muted Preview
            </span>
            <h2 className="text-sm font-semibold text-white truncate">
              {title || 'Karaoke Track Preview'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-zinc-800">
          <YouTubePlayer
            videoId={videoId}
            playing={true}
            muted={true}
            onEnded={() => {}}
            onBlocked={(reason) => setBlockedReason(reason)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-zinc-400">
            {blockedReason
              ? `This channel blocks embedding (${blockedReason}). Use Launch YouTube Window instead.`
              : 'Playing muted on your laptop only — nothing is sent to the main speakers.'}
          </p>

          <button
            type="button"
            onClick={() => onLaunchProjectorWindow(videoId)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
          >
            Launch YouTube Window
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
