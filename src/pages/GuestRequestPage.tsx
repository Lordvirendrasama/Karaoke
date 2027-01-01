import { useState, type FormEvent } from 'react';
import { CheckCircle2, Mic2, PauseCircle, Sparkles } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { useKaraokeSync } from '../lib/sync';

export function GuestRequestPage() {
  const { eventState, loading, submitGuestRequest } = useKaraokeSync();

  const [guestName, setGuestName] = useState('');
  const [songTitle, setSongTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isEnded = eventState.event_ended || eventState.queue_ending;
  const isPaused = !eventState.accepting_requests;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const cleanName = guestName.trim();
    const cleanSong = songTitle.trim();

    if (!cleanName || !cleanSong) {
      setFormError('Please enter your name and the song title.');
      return;
    }

    // Prevent accidental double-submits within 60 seconds
    const dedupKey = `karaoke_last_req_${cleanName.toLowerCase()}_${cleanSong.toLowerCase()}`;
    const lastTs = Number(sessionStorage.getItem(dedupKey) || 0);
    if (lastTs && Date.now() - lastTs < 60_000) {
      setFormError('You already submitted this song a moment ago.');
      return;
    }

    setSubmitting(true);
    try {
      await submitGuestRequest({
        guest_name: cleanName,
        song_title: cleanSong,
        artist,
      });
      sessionStorage.setItem(dedupKey, String(Date.now()));
      setSubmitted(true);
      setSongTitle('');
      setArtist('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not send request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#08080a] text-zinc-100 flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center mb-4">
            <Mic2 className="w-6 h-6 text-red-500" />
          </div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-zinc-400 font-medium mb-1.5">
            Private Event Karaoke
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Request a Song
          </h1>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800/80 p-6 shadow-2xl">
          {!isSupabaseConfigured ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-sm font-medium text-zinc-200">Setup Required</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Supabase environment variables are not configured yet. Please ask the event host.
              </p>
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-sm text-zinc-400">Connecting...</div>
          ) : isEnded ? (
            <div className="text-center py-8 space-y-3">
              <Sparkles className="w-8 h-8 text-red-500 mx-auto" />
              <h2 className="text-lg font-medium text-white">Thank You for Singing!</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Tonight&apos;s karaoke queue has ended. Song requests are now closed.
              </p>
            </div>
          ) : isPaused ? (
            <div className="text-center py-8 space-y-3">
              <PauseCircle className="w-8 h-8 text-zinc-400 mx-auto" />
              <h2 className="text-lg font-medium text-white">Requests Are Paused</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                The host has temporarily paused new song requests. Please check back in a moment.
              </p>
            </div>
          ) : submitted ? (
            <div className="text-center py-6 space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-lg font-medium text-white">Request Sent!</h2>
                <p className="text-sm text-zinc-400">
                  The host has received your request and will add it to the queue shortly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="w-full mt-2 py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-sm font-medium text-white transition-colors cursor-pointer"
              >
                Request Another Song
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="guest-name"
                  className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5"
                >
                  Your Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="guest-name"
                  type="text"
                  required
                  maxLength={60}
                  placeholder="e.g. Maya"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70 focus:ring-1 focus:ring-red-500/40 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="song-title"
                  className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5"
                >
                  Song Title <span className="text-red-500">*</span>
                </label>
                <input
                  id="song-title"
                  type="text"
                  required
                  maxLength={100}
                  placeholder="e.g. Mr. Brightside"
                  value={songTitle}
                  onChange={(e) => setSongTitle(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70 focus:ring-1 focus:ring-red-500/40 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="artist"
                  className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5"
                >
                  Artist
                </label>
                <input
                  id="artist"
                  type="text"
                  maxLength={80}
                  placeholder="e.g. The Killers"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70 focus:ring-1 focus:ring-red-500/40 transition-colors"
                />
              </div>

              {formError && (
                <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white tracking-wide transition-colors cursor-pointer"
              >
                {submitting ? 'Sending Request...' : 'Submit Request'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-zinc-600 mt-6">
          Your host will call your name when it&apos;s your turn.
        </p>
      </div>
    </div>
  );
}
