import { useState, type FormEvent, type ReactNode } from 'react';
import { Lock, Mic2 } from 'lucide-react';

const SESSION_KEY = 'karaoke_operator_unlocked_v1';

function getConfiguredPin(): string {
  return import.meta.env.VITE_OPERATOR_PIN?.trim() || '2026';
}

export function lockOperatorSession() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  window.location.reload();
}

export function OperatorGate({ children }: { children: ReactNode }) {
  const expectedPin = getConfiguredPin();

  const [unlocked, setUnlocked] = useState<boolean>(() => {
    return (
      sessionStorage.getItem(SESSION_KEY) === expectedPin ||
      localStorage.getItem(SESSION_KEY) === expectedPin
    );
  });

  const [pinInput, setPinInput] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);

  if (unlocked) {
    return <>{children}</>;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pinInput.trim() === expectedPin) {
      sessionStorage.setItem(SESSION_KEY, expectedPin);
      if (rememberDevice) {
        localStorage.setItem(SESSION_KEY, expectedPin);
      }
      setError(null);
      setUnlocked(true);
    } else {
      setError('Incorrect passcode.');
    }
  }

  return (
    <div className="min-h-dvh bg-[#08080a] text-zinc-100 flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-zinc-800/80 p-6 shadow-2xl space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center mb-3">
            <Lock className="w-5 h-5 text-red-500" />
          </div>
          <h1 className="text-lg font-semibold text-white">Operator Access</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Enter your host passcode to manage the queue and playback.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="password"
              autoFocus
              required
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter operator passcode"
              className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-500/70"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 accent-red-600"
            />
            Remember on this device
          </label>

          {error && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            Unlock Dashboard
          </button>
        </form>

        <div className="pt-3 border-t border-zinc-800/70 text-center">
          <a
            href="/request"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
          >
            <Mic2 className="w-3.5 h-3.5 text-red-500" />
            Looking to request a song? Go to Guest Page
          </a>
        </div>
      </div>
    </div>
  );
}
