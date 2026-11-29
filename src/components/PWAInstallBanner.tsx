import React, { useState } from 'react';
import { Download, WifiOff, Share, X, RefreshCw } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { flushOfflineQueue } from '../utils/offlineQueue.ts';

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (!canInstall && !isIOS) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (isIOS ? setShowIOSGuide(true) : promptInstall())}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap"
        title="Install RaOne AI App for fast offline-ready access"
      >
        <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-[#111622] border border-slate-700 p-5 text-slate-100 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Install RaOne AI on iPhone / iPad</span>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed flex items-center gap-2">
              <Share className="w-4 h-4 text-sky-400 shrink-0" />
              <span>
                Tap the Safari <strong>Share</strong> button below, then select{' '}
                <strong>Add to Home Screen</strong>.
              </span>
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { isOnline, queuedCount } = useOnlineStatus();
  const [syncing, setSyncing] = useState(false);

  if (isOnline && queuedCount === 0) return null;

  return (
    <div
      role="status"
      className={`px-3 py-1.5 text-xs flex items-center justify-center gap-2 border-b ${
        isOnline
          ? 'bg-sky-950/60 border-sky-500/30 text-sky-200'
          : 'bg-amber-950/60 border-amber-500/30 text-amber-200'
      }`}
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {!isOnline
          ? `Offline Mode Active${queuedCount > 0 ? ` · ${queuedCount} action(s) queued for auto-sync` : ' · Cached workspace available'}`
          : `${queuedCount} offline action(s) ready to sync`}
      </span>
      {isOnline && queuedCount > 0 && (
        <button
          type="button"
          onClick={async () => {
            setSyncing(true);
            await flushOfflineQueue().catch(() => {});
            setSyncing(false);
          }}
          className="px-2 py-0.5 rounded bg-sky-500 text-slate-950 font-semibold flex items-center gap-1"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
          <span>Sync Now</span>
        </button>
      )}
    </div>
  );
};
