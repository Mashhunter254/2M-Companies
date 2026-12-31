import { LogOut, ArrowLeft } from 'lucide-react';

interface BrandHeaderProps {
  userName?: string;
  roleLabel?: string;
  onSignOut?: () => void;
  onBackToAdmin?: () => void;
}

export function BrandHeader({
  userName,
  roleLabel,
  onSignOut,
  onBackToAdmin,
}: BrandHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-14 bg-[#FFC400] text-black border-b border-black/15">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="min-h-[40px] min-w-[40px] -ml-2 px-2 flex items-center justify-center rounded-lg hover:bg-black/10 transition-colors shrink-0"
              aria-label="Back to admin"
            >
              <ArrowLeft className="w-5 h-5 text-black" />
            </button>
          )}
          <span className="font-display font-black text-xl sm:text-2xl tracking-tight text-black whitespace-nowrap shrink-0">
            2M BITES
          </span>
        </div>

        {(userName || onSignOut) && (
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            {userName && (
              <span className="hidden sm:inline text-sm font-semibold text-black/85 truncate max-w-[200px]">
                {userName}
                {roleLabel ? ` · ${roleLabel}` : ''}
              </span>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-black text-white text-sm font-semibold hover:bg-black/85 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
