import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import type {
  AdminOverviewDTO,
  AuthSessionUser,
  InvestorDashboardDTO,
} from './lib/types.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { InvestorView } from './components/InvestorView.tsx';
import { AdminView } from './components/AdminView.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [investorData, setInvestorData] = useState<InvestorDashboardDTO | null>(null);
  const [adminData, setAdminData] = useState<AdminOverviewDTO | null>(null);
  const [previewData, setPreviewData] = useState<InvestorDashboardDTO | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [uninvitedEmail, setUninvitedEmail] = useState<string | null>(null);

  const loadRoleData = useCallback(async (user: User) => {
    setLoadingData(true);
    setAuthError(null);
    setUninvitedEmail(null);
    try {
      const meRes = await authFetch('/api/me');
      const meBody = await meRes.json().catch(() => ({}));
      if (!meRes.ok) {
        if (meRes.status === 403) {
          setUninvitedEmail(user.email || 'this account');
        }
        setSessionUser(null);
        setAdminData(null);
        setInvestorData(null);
        setAuthError(meBody?.error || 'Access denied.');
        return;
      }

      const session = meBody.user as AuthSessionUser;
      setSessionUser(session);

      if (session.role === 'admin') {
        const admRes = await authFetch('/api/admin/overview');
        const admBody = await admRes.json().catch(() => ({}));
        if (!admRes.ok) {
          setAuthError(admBody?.error || 'Could not load owner dashboard.');
          return;
        }
        setAdminData(admBody as AdminOverviewDTO);
        setInvestorData(null);
      } else {
        const invRes = await authFetch('/api/investor/dashboard');
        const invBody = await invRes.json().catch(() => ({}));
        if (!invRes.ok) {
          setAuthError(invBody?.error || 'Could not load investor dashboard.');
          return;
        }
        setInvestorData(invBody as InvestorDashboardDTO);
        setAdminData(null);
      }
    } catch {
      setAuthError('Could not connect to the 2M Bites server. Please try again.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void loadRoleData(user);
      } else {
        setSessionUser(null);
        setAdminData(null);
        setInvestorData(null);
        setPreviewData(null);
        setAuthError(null);
        setUninvitedEmail(null);
      }
    });
    return () => unsub();
  }, [loadRoleData]);

  const handleRefreshAdmin = useCallback(async () => {
    const res = await authFetch('/api/admin/overview');
    if (res.ok) {
      const body = (await res.json()) as AdminOverviewDTO;
      setAdminData(body);
    }
  }, []);

  const handlePreviewInvestor = useCallback(async (investorId: number) => {
    setLoadingData(true);
    try {
      const res = await authFetch(`/api/admin/preview-investor/${investorId}`);
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setPreviewData(body as InvestorDashboardDTO);
      } else {
        setAuthError(body?.error || 'Unable to load investor preview.');
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setPreviewData(null);
    await logOut();
  }, []);

  if (!authReady || (firebaseUser && loadingData && !sessionUser && !uninvitedEmail)) {
    return (
      <div className="min-h-dvh bg-black text-white flex flex-col items-center justify-center p-6">
        <div className="font-display font-black text-3xl text-[#FFC400] tracking-tight">
          2M BITES
        </div>
        <p className="text-sm text-[#B3B3B3] mt-3">Loading private dashboard…</p>
      </div>
    );
  }

  if (!firebaseUser || !sessionUser) {
    return (
      <>
        <LoginScreen
          authError={authError}
          uninvitedEmail={uninvitedEmail}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Admin read-only preview of a specific investor's exact screen
  if (sessionUser.role === 'admin' && previewData) {
    return (
      <>
        <InvestorView
          data={previewData}
          onSignOut={handleSignOut}
          onBackToAdmin={() => setPreviewData(null)}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (sessionUser.role === 'admin' && adminData) {
    return (
      <>
        <AdminView
          data={adminData}
          ownerName={sessionUser.fullName}
          onRefresh={handleRefreshAdmin}
          onPreviewInvestor={handlePreviewInvestor}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (sessionUser.role === 'investor' && investorData) {
    return (
      <>
        <InvestorView data={investorData} onSignOut={handleSignOut} />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-black text-white flex flex-col items-center justify-center p-6 text-center gap-4">
      <p className="font-display font-black text-3xl text-[#FFC400]">2M BITES</p>
      <p className="text-sm text-[#F87171] max-w-md">
        {authError || 'Unable to load your dashboard.'}
      </p>
      <button
        type="button"
        onClick={() => firebaseUser && loadRoleData(firebaseUser)}
        className="min-h-[44px] px-5 rounded-xl bg-[#FFC400] text-black font-bold text-sm"
      >
        Try Again
      </button>
    </div>
  );
}
