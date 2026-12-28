import { useState } from 'react';
import { Check, Copy, QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface QrCodeModalProps {
  open: boolean;
  onClose: () => void;
}

export function QrCodeModal({ open, onClose }: QrCodeModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const requestUrl = `${window.location.origin}/request`;
  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(requestUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-zinc-800 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-red-500" />
            <h2 className="text-base font-semibold text-white">Guest Request QR Code</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white rounded-2xl p-5 flex items-center justify-center mx-auto w-fit mb-5">
          <QRCodeSVG value={requestUrl} size={208} level="M" />
        </div>

        <p className="text-xs text-zinc-400 text-center mb-3">
          Guests can scan this code with their phone camera to request a song.
        </p>

        <div className="flex items-center gap-2 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2">
          <span className="text-xs text-zinc-300 truncate flex-1 font-mono">{requestUrl}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition-colors cursor-pointer shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy
              </>
            )}
          </button>
        </div>

        {isLocalhost && (
          <p className="text-[11px] text-amber-400/90 text-center mt-3 leading-relaxed">
            Tip: You are on localhost. To let phones on the same Wi-Fi scan and connect, open the
            app using your laptop&apos;s local IP address (e.g. via <code className="font-mono">npm run dev -- --host</code>).
          </p>
        )}
      </div>
    </div>
  );
}
