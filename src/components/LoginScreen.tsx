import { useState, type FormEvent } from 'react';
import { Lock, Mail, ArrowRight } from 'lucide-react';
import { signInWithEmail, signInWithGoogle } from '../lib/firebase.ts';
import { InvestorNotice } from './InvestorNotice.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface LoginScreenProps {
  authError: string | null;
  uninvitedEmail: string | null;
  onSignOut: () => void;
}

export function LoginScreen({ authError, uninvitedEmail, onSignOut }: LoginScreenProps) {
  const [mode, setMode] = useState<'google' | 'email'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [heroBroken, setHeroBroken] = useState(false);

  async function handleGoogleLogin() {
    setBusy(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setLocalError('Sign-in popup was closed. Please try again.');
      } else {
        setLocalError('Could not complete Google sign-in. Please allow popups and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setLocalError('Enter your invited email and password.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await signInWithEmail(email, password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/operation-not-allowed') {
        setLocalError(
          'Email/password login is not enabled for this workspace yet. Please use Google sign-in with your invited email.',
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setLocalError('Incorrect email or password.');
      } else {
        setLocalError('Sign-in failed. Please check your credentials and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  const shownError = localError || authError;

  return (
    <div className="min-h-dvh bg-black text-white flex flex-col">
      <header className="h-14 bg-[#FFC400] text-black flex items-center px-4 sm:px-6 border-b border-black/15">
        <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
          <span className="font-display font-black text-2xl tracking-tight text-black whitespace-nowrap">
            2M BITES
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left editorial kiosk panel */}
          <div className="lg:col-span-7 flex flex-col justify-between bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl overflow-hidden">
            <div className="relative h-52 sm:h-64 lg:h-80 w-full bg-gradient-to-br from-[#2A2208] via-[#141414] to-black overflow-hidden">
              {!heroBroken && (
                <img
                  src="/src/assets/images/kiosk_fries_hero_1798721469206.jpg"
                  alt="Crispy golden fries served at 2M Bites kiosk in Nairobi"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroBroken(true)}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#1C1C1C] via-black/35 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5">
                <p className="text-xs font-medium text-[#FFC400] tracking-wide">
                  Nairobi, Kenya · Private Shareholder Portal
                </p>
                <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white mt-1 leading-[1.08] [text-wrap:balance]">
                  Honest monthly numbers for 2M Bites.
                </h1>
              </div>
            </div>

            <div className="p-5 sm:p-6 grid grid-cols-3 gap-4 border-t border-[#2E2E2E]">
              <div>
                <p className="text-xs text-[#B3B3B3]">Total Shares</p>
                <p className="font-display font-extrabold text-2xl text-[#FFC400] tabular-nums mt-0.5">
                  100
                </p>
              </div>
              <div>
                <p className="text-xs text-[#B3B3B3]">Share Price</p>
                <p className="font-display font-extrabold text-2xl text-white tabular-nums mt-0.5">
                  KSh 1,000
                </p>
              </div>
              <div>
                <p className="text-xs text-[#B3B3B3]">Investor Pool</p>
                <p className="font-display font-extrabold text-2xl text-white tabular-nums mt-0.5">
                  50 max
                </p>
              </div>
            </div>
          </div>

          {/* Right sign-in panel */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-5">
            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-6 sm:p-7 flex flex-col gap-5">
              <div>
                <div className="flex items-center gap-2 text-sm text-[#B3B3B3] mb-2">
                  <Lock className="w-4 h-4 text-[#FFC400]" aria-hidden="true" />
                  <span>Invite-only access · No public sign-up</span>
                </div>
                <h2 className="font-display font-bold text-2xl text-white">
                  Sign in to your account
                </h2>
                <p className="text-sm text-[#B3B3B3] mt-1.5 leading-relaxed">
                  Only invited shareholders and the kiosk owner can open this dashboard.
                </p>
              </div>

              {uninvitedEmail ? (
                <div className="bg-black border border-[#F87171]/40 rounded-xl p-4 space-y-3">
                  <p className="text-sm text-[#F87171] font-semibold">
                    Access not granted for {uninvitedEmail}
                  </p>
                  <p className="text-sm text-[#B3B3B3] leading-relaxed">
                    {authError ||
                      'This email has not been invited to 2M Bites. Ask the kiosk owner to add your account first.'}
                  </p>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="w-full min-h-[44px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm transition-colors"
                  >
                    Sign in with a different email
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-black rounded-xl border border-[#2E2E2E]">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('google');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                        mode === 'google'
                          ? 'bg-[#2A2A2A] text-white'
                          : 'text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      Google Sign-In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('email');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                        mode === 'email'
                          ? 'bg-[#2A2A2A] text-white'
                          : 'text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      Email Login
                    </button>
                  </div>

                  {shownError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F87171]/40 bg-black p-3.5 text-sm text-[#F87171]"
                    >
                      {shownError}
                    </div>
                  )}

                  {mode === 'google' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleLogin}
                      className="w-full min-h-[50px] px-5 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-60 text-black font-bold text-base transition-colors flex items-center justify-center gap-2"
                    >
                      <span>{busy ? 'Opening Google…' : 'Continue with Google'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <form onSubmit={handleEmailLogin} className="space-y-4">
                      <div>
                        <label
                          htmlFor="login-email"
                          className="block text-sm font-medium text-white mb-1.5"
                        >
                          Invited email
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#B3B3B3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="login-email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.co.ke"
                            className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-black border border-[#2E2E2E] text-white placeholder:text-[#737373] text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="login-password"
                          className="block text-sm font-medium text-white mb-1.5"
                        >
                          Password
                        </label>
                        <input
                          id="login-password"
                          type="password"
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full min-h-[46px] px-4 rounded-xl bg-black border border-[#2E2E2E] text-white placeholder:text-[#737373] text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[50px] px-5 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-60 text-black font-bold text-base transition-colors"
                      >
                        {busy ? 'Signing in…' : 'Sign in'}
                      </button>
                    </form>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#2E2E2E]">
                    <p className="text-xs text-[#B3B3B3] leading-relaxed">
                      Investors view only their own shares, payouts, and closed months.
                    </p>
                    <PWAInstallButton variant="subtle" />
                  </div>
                </>
              )}
            </div>

            <InvestorNotice />
          </div>
        </div>
      </main>
    </div>
  );
}
