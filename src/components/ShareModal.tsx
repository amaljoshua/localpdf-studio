import { Check, Copy, Share2, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useStudioStore } from '../store/useStudioStore';

export function ShareModal() {
  const { isShareModalOpen, setShareModalOpen } = useStudioStore();
  const [copied, setCopied] = useState(false);

  if (!isShareModalOpen) return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? window.location.origin + window.location.pathname
      : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'LocalPDF Studio',
          text: 'All-in-one privacy-first PDF workstation — 20 tools running 100% locally in your browser with zero uploads.',
          url: shareUrl,
        });
      } catch {
        // User dismissed native share sheet
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl surface-panel border border-strong shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center">
              <Share2 className="w-4 h-4 text-[#10B981]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-primary">
                Share LocalPDF Studio
              </h3>
              <p className="text-xs text-secondary">
                Zero-login, unlimited client-side PDF tools
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShareModalOpen(false)}
            className="p-1 rounded-md text-muted hover:text-primary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-[#10B981]/12 border border-[#10B981]/25 flex items-center gap-2.5 text-xs text-primary">
          <ShieldCheck className="w-4 h-4 shrink-0 text-[#10B981]" />
          <span>100% Local Processing • Works Offline (PWA) • No Daily Limits</span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            className="flex-1 px-3 py-2 text-xs rounded-lg surface-elevated border border-subtle text-secondary font-mono"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-zinc-950 text-xs font-semibold flex items-center gap-1.5"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {'share' in navigator && (
          <button
            type="button"
            onClick={handleNativeShare}
            className="w-full py-2 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-medium text-primary"
          >
            Open Device Share Sheet
          </button>
        )}
      </div>
    </div>
  );
}
