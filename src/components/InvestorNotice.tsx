import { AlertTriangle } from 'lucide-react';
import { INVESTOR_NOTICE } from '../lib/types.ts';

export function InvestorNotice() {
  return (
    <aside
      aria-label="Investment risk notice"
      className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-xl p-4 sm:p-5 flex items-start gap-3"
    >
      <AlertTriangle className="w-5 h-5 text-[#FFC400] shrink-0 mt-0.5" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-white">
        {INVESTOR_NOTICE}
      </p>
    </aside>
  );
}
