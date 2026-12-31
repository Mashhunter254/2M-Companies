import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../lib/usePWAInstall.ts';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-4 right-4 md:left-auto md:right-4 z-40 bg-[#1C1C1C] border border-[#FFC400] text-white rounded-xl px-4 py-2.5 text-sm font-medium flex items-center gap-2.5"
    >
      <WifiOff className="w-4 h-4 text-[#FFC400] shrink-0" aria-hidden="true" />
      <span>Offline — reconnect to sync or save changes.</span>
    </div>
  );
}
