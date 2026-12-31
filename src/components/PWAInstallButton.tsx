import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall.ts';
import { ModalSheet } from './ModalSheet.tsx';

interface PWAInstallButtonProps {
  variant?: 'default' | 'subtle';
}

export function PWAInstallButton({ variant = 'default' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'default'
      ? 'min-h-[42px] px-4 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0'
      : 'min-h-[40px] px-3.5 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] hover:border-[#FFC400] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button type="button" onClick={handleClick} className={baseClass}>
        <Smartphone className={`w-4 h-4 ${variant === 'subtle' ? 'text-[#FFC400]' : ''}`} />
        <span>{isInstallable ? 'Install on Phone' : 'Save to Home Screen'}</span>
      </button>

      <ModalSheet
        open={showGuide}
        title="Save 2M Bites to Your Phone"
        subtitle="Open it full-screen like an app straight from your home screen."
        onClose={() => setShowGuide(false)}
      >
        {isIOS ? (
          <ol className="space-y-3 text-sm text-white leading-relaxed list-decimal list-inside">
            <li>
              Tap the <span className="font-semibold text-[#FFC400]">Share</span> button in Safari at the bottom of your screen.
            </li>
            <li>
              Scroll down and tap{' '}
              <span className="font-semibold text-[#FFC400]">Add to Home Screen</span>.
            </li>
            <li>
              Tap <span className="font-semibold text-[#FFC400]">Add</span> in the top corner.
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-sm text-white leading-relaxed list-decimal list-inside">
            <li>
              Tap the <span className="font-semibold text-[#FFC400]">three dots (⋮)</span> menu in Chrome at the top right.
            </li>
            <li>
              Tap <span className="font-semibold text-[#FFC400]">Install app</span> or{' '}
              <span className="font-semibold text-[#FFC400]">Add to Home screen</span>.
            </li>
            <li>
              Confirm to place the yellow <span className="font-semibold text-[#FFC400]">2M</span> icon on your phone.
            </li>
          </ol>
        )}

        <p className="text-xs text-[#B3B3B3] mt-4 leading-relaxed">
          Your live kiosk ledger stays synced securely in the cloud so your invited investors see updates from their phones too.
        </p>

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="mt-5 w-full min-h-[46px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm"
        >
          Got it
        </button>
      </ModalSheet>
    </>
  );
}
