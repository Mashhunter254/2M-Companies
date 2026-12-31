import { useMemo, useState, type FormEvent } from 'react';
import {
  Receipt,
  Users,
  CalendarCheck,
  Banknote,
  Plus,
  Trash2,
  Eye,
  Lock,
  CheckCircle2,
  Clock,
  FileEdit,
  Pencil,
  Download,
} from 'lucide-react';
import { BrandHeader } from './BrandHeader.tsx';
import { ModalSheet } from './ModalSheet.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { downloadAdminCsvBackup, downloadAdminJsonBackup } from '../lib/exportBackup.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  BUSINESS_RULES,
  CATEGORY_LABELS,
  type AdminOverviewDTO,
  type EntryCategory,
  type InvestorProfileDTO,
  type MonthlyPeriodDTO,
  type PayoutDTO,
} from '../lib/types.ts';
import {
  formatDateLabel,
  formatKsh,
  formatKshSmart,
  formatMonthLabel,
  getTodayIso,
} from '../lib/format.ts';

type AdminTab = 'ledger' | 'investors' | 'months' | 'payouts';

interface AdminViewProps {
  data: AdminOverviewDTO;
  ownerName: string;
  onRefresh: () => Promise<void>;
  onPreviewInvestor: (investorId: number) => Promise<void>;
  onSignOut: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  closed_month_correction: 'Correction',
  payout_marked_paid: 'Payout Paid',
  month_closed: 'Month Closed',
  investor_invited: 'Investor Added',
  shares_updated: 'Shares Updated',
};

export function AdminView({
  data,
  ownerName,
  onRefresh,
  onPreviewInvestor,
  onSignOut,
}: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('ledger');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [kioskImgBroken, setKioskImgBroken] = useState(false);

  // Daily entry form state
  const [entryDate, setEntryDate] = useState(getTodayIso());
  const [entryCategory, setEntryCategory] = useState<EntryCategory>('sales');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [entryFilterMonth, setEntryFilterMonth] = useState<string>('all');

  // Investor modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [invShares, setInvShares] = useState('5');
  const [invJoinedDate, setInvJoinedDate] = useState(getTodayIso());

  const [editingInvestor, setEditingInvestor] = useState<InvestorProfileDTO | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editShares, setEditShares] = useState('1');
  const [editActive, setEditActive] = useState(true);
  const [editReason, setEditReason] = useState('');

  // Close month modal
  const [closingMonth, setClosingMonth] = useState<MonthlyPeriodDTO | null>(null);

  // Closed-month correction modal
  const [correctingMonth, setCorrectingMonth] = useState<MonthlyPeriodDTO | null>(null);
  const [corrCategory, setCorrCategory] = useState<EntryCategory>('ingredients_packaging');
  const [corrDirection, setCorrDirection] = useState<'add' | 'reduce'>('add');
  const [corrAmount, setCorrAmount] = useState('');
  const [corrReason, setCorrReason] = useState('');

  // Mark payout paid modal
  const [payingPayout, setPayingPayout] = useState<PayoutDTO | null>(null);
  const [paidDate, setPaidDate] = useState(getTodayIso());
  const [mpesaRef, setMpesaRef] = useState('');
  const [payoutFilter, setPayoutFilter] = useState<'all' | 'pending' | 'paid'>('all');

  // Clear sample data & backup modals
  const [clearSampleOpen, setClearSampleOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);

  const { capTable, payoutSummary, currentOpenMonth, activeLossCarryforwardKsh, months, investors, entries, payouts, correctionLogs, hasSampleData } =
    data;

  const closedMonthKeys = useMemo(
    () => new Set(months.filter((m) => m.status === 'closed').map((m) => m.monthKey)),
    [months],
  );

  const entryMonths = useMemo(() => {
    const keys = Array.from(new Set(entries.map((e) => e.monthKey)));
    return keys.sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filteredEntries = useMemo(
    () =>
      entryFilterMonth === 'all'
        ? entries
        : entries.filter((e) => e.monthKey === entryFilterMonth),
    [entries, entryFilterMonth],
  );

  const filteredPayouts = useMemo(
    () =>
      payoutFilter === 'all'
        ? payouts
        : payouts.filter((p) => p.status === payoutFilter),
    [payouts, payoutFilter],
  );

  function notify(kind: 'success' | 'error', text: string) {
    setBanner({ kind, text });
    if (kind === 'success') {
      window.setTimeout(() => {
        setBanner((prev) => (prev?.text === text ? null : prev));
      }, 5000);
    }
  }

  async function apiAction(url: string, init: RequestInit, successText: string) {
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await authFetch(url, init);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('error', body?.error || 'Action could not be completed.');
        return false;
      }
      await onRefresh();
      notify('success', successText);
      return true;
    } catch {
      notify('error', 'Network error. Please try again.');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddEntry(e: FormEvent) {
    e.preventDefault();
    const amount = Number(entryAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      notify('error', 'Enter a whole-shilling amount greater than 0.');
      return;
    }
    const ok = await apiAction(
      '/api/admin/entries',
      {
        method: 'POST',
        body: JSON.stringify({
          entryDate,
          category: entryCategory,
          amountKsh: amount,
          notes: entryNotes,
        }),
      },
      `Saved ${CATEGORY_LABELS[entryCategory]} entry for ${formatDateLabel(entryDate)}.`,
    );
    if (ok) {
      setEntryAmount('');
      setEntryNotes('');
    }
  }

  async function handleDeleteEntry(entryId: number) {
    await apiAction(
      `/api/admin/entries/${entryId}`,
      { method: 'DELETE' },
      'Entry removed.',
    );
  }

  async function handleInviteInvestor(e: FormEvent) {
    e.preventDefault();
    const shares = Number(invShares);
    if (!Number.isInteger(shares) || shares < 1) {
      notify('error', 'Enter at least 1 share.');
      return;
    }
    const ok = await apiAction(
      '/api/admin/investors',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: invName,
          email: invEmail,
          phone: invPhone,
          sharesHeld: shares,
          joinedDate: invJoinedDate,
        }),
      },
      `Added ${invName.trim()} with ${shares} share(s).`,
    );
    if (ok) {
      setInviteOpen(false);
      setInvName('');
      setInvEmail('');
      setInvPhone('');
      setInvShares('5');
    }
  }

  function openEditInvestor(inv: InvestorProfileDTO) {
    setEditingInvestor(inv);
    setEditName(inv.fullName);
    setEditPhone(inv.phone);
    setEditShares(String(inv.sharesHeld));
    setEditActive(inv.isActive);
    setEditReason('');
  }

  async function handleUpdateInvestor(e: FormEvent) {
    e.preventDefault();
    if (!editingInvestor) return;
    const shares = Number(editShares);
    if (!Number.isInteger(shares) || shares < 1) {
      notify('error', 'Investor must hold at least 1 share.');
      return;
    }
    const ok = await apiAction(
      `/api/admin/investors/${editingInvestor.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editName,
          phone: editPhone,
          sharesHeld: shares,
          isActive: editActive,
          reason: editReason,
        }),
      },
      `Updated profile for ${editName.trim()}.`,
    );
    if (ok) setEditingInvestor(null);
  }

  async function handleCloseMonthConfirm() {
    if (!closingMonth) return;
    const ok = await apiAction(
      `/api/admin/months/${closingMonth.monthKey}/close`,
      { method: 'POST' },
      `${formatMonthLabel(closingMonth.monthKey)} is now closed and locked.`,
    );
    if (ok) setClosingMonth(null);
  }

  function openCorrection(month: MonthlyPeriodDTO) {
    setCorrectingMonth(month);
    setCorrCategory('ingredients_packaging');
    setCorrDirection('add');
    setCorrAmount('');
    setCorrReason('');
  }

  async function handleLogCorrection(e: FormEvent) {
    e.preventDefault();
    if (!correctingMonth) return;
    const absAmt = Number(corrAmount);
    if (!Number.isInteger(absAmt) || absAmt <= 0) {
      notify('error', 'Enter a positive whole-shilling adjustment amount.');
      return;
    }
    const signed = corrDirection === 'add' ? absAmt : -absAmt;
    const ok = await apiAction(
      `/api/admin/months/${correctingMonth.monthKey}/correction`,
      {
        method: 'POST',
        body: JSON.stringify({
          category: corrCategory,
          adjustmentKsh: signed,
          reason: corrReason,
        }),
      },
      `Correction logged for ${formatMonthLabel(correctingMonth.monthKey)} and carried to the open month.`,
    );
    if (ok) setCorrectingMonth(null);
  }

  function openMarkPaid(p: PayoutDTO) {
    setPayingPayout(p);
    setPaidDate(getTodayIso());
    setMpesaRef('');
  }

  async function handleMarkPaid(e: FormEvent) {
    e.preventDefault();
    if (!payingPayout) return;
    const ok = await apiAction(
      `/api/admin/payouts/${payingPayout.id}/mark-paid`,
      {
        method: 'POST',
        body: JSON.stringify({
          paidDate,
          mpesaReference: mpesaRef.trim().toUpperCase(),
        }),
      },
      `Marked ${payingPayout.investorName || 'investor'} payout as paid.`,
    );
    if (ok) setPayingPayout(null);
  }

  async function handleClearSampleData() {
    const ok = await apiAction(
      '/api/admin/clear-sample-data',
      { method: 'POST' },
      'Sample records cleared. Ready for live kiosk bookkeeping.',
    );
    if (ok) setClearSampleOpen(false);
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Receipt }> = [
    { id: 'ledger', label: 'Daily Ledger', icon: Receipt },
    { id: 'investors', label: 'Investors', icon: Users },
    { id: 'months', label: 'Months', icon: CalendarCheck },
    { id: 'payouts', label: 'Payouts', icon: Banknote },
  ];

  const ownerPct = (capTable.ownerShares / capTable.totalShares) * 100;
  const investorPct = (capTable.assignedInvestorShares / capTable.totalShares) * 100;

  return (
    <div className="min-h-dvh bg-black text-white flex flex-col pb-24 md:pb-12">
      <BrandHeader
        userName={ownerName}
        roleLabel="Owner"
        onSignOut={onSignOut}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
        {/* Header & Controls */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[#B3B3B3]">
              Owner Console · KSh Bookkeeping
              {hasSampleData ? ' · Includes sample data' : ''}
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white tracking-tight mt-1">
              2M Bites Operations
            </h1>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] hover:border-[#FFC400] text-sm font-semibold text-white transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#FFC400]" />
              <span>Save Backup</span>
            </button>
            <PWAInstallButton variant="subtle" />
            {hasSampleData && (
              <button
                type="button"
                onClick={() => setClearSampleOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] hover:border-[#F87171]/60 text-sm font-medium text-[#B3B3B3] hover:text-white transition-colors whitespace-nowrap"
              >
                Clear Sample Data
              </button>
            )}
            <div className="hidden md:flex items-center gap-1 p-1 bg-[#1C1C1C] border border-[#2E2E2E] rounded-xl">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    tab === t.id
                      ? 'bg-[#FFC400] text-black'
                      : 'text-[#B3B3B3] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Status Feedback Banner */}
        {banner && (
          <div
            role={banner.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center justify-between gap-3 ${
              banner.kind === 'success'
                ? 'bg-[#1C1C1C] border-[#4ADE80]/50 text-[#4ADE80]'
                : 'bg-[#1C1C1C] border-[#F87171]/50 text-[#F87171]'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs underline text-white/80 hover:text-white shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-[#B3B3B3]">Open Month Net</p>
            <p
              className={`font-display font-extrabold text-2xl sm:text-3xl tabular-nums mt-1.5 ${
                (currentOpenMonth?.netProfitKsh ?? 0) >= 0
                  ? 'text-[#FFC400]'
                  : 'text-[#F87171]'
              }`}
            >
              {currentOpenMonth ? formatKsh(currentOpenMonth.netProfitKsh) : 'KSh 0'}
            </p>
            <p className="text-xs text-[#B3B3B3] mt-1">
              {currentOpenMonth ? formatMonthLabel(currentOpenMonth.monthKey, true) : 'No open month'}
            </p>
          </div>

          <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-[#B3B3B3]">Pending Payouts</p>
            <p className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFC400] tabular-nums mt-1.5">
              {formatKshSmart(payoutSummary.pendingTotalKsh)}
            </p>
            <p className="text-xs text-[#B3B3B3] mt-1 tabular-nums">
              {payoutSummary.pendingCount} transfer{payoutSummary.pendingCount === 1 ? '' : 's'} awaiting M-Pesa
            </p>
          </div>

          <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-[#B3B3B3]">Investor Shares</p>
            <p className="font-display font-extrabold text-2xl sm:text-3xl text-white tabular-nums mt-1.5">
              {capTable.assignedInvestorShares} / 50
            </p>
            <p className="text-xs text-[#B3B3B3] mt-1 tabular-nums">
              {capTable.investorCount} / {capTable.maxInvestors} investors · {capTable.availableInvestorShares} open
            </p>
          </div>

          <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm text-[#B3B3B3]">Loss Carryforward</p>
              <p
                className={`font-display font-extrabold text-2xl sm:text-3xl tabular-nums mt-1.5 ${
                  activeLossCarryforwardKsh > 0 ? 'text-[#F87171]' : 'text-[#4ADE80]'
                }`}
              >
                {formatKsh(activeLossCarryforwardKsh)}
              </p>
              <p className="text-xs text-[#B3B3B3] mt-1">
                {activeLossCarryforwardKsh > 0 ? 'Recovers first' : 'All clear'}
              </p>
            </div>
            {!kioskImgBroken && (
              <img
                src="/src/assets/images/kiosk_counter_dusk_1798721469903.jpg"
                alt="2M Bites Nairobi kiosk"
                referrerPolicy="no-referrer"
                onError={() => setKioskImgBroken(true)}
                className="hidden sm:block w-14 h-14 rounded-xl object-cover shrink-0 border border-[#2E2E2E]"
              />
            )}
          </div>
        </section>

        {/* TAB 1: DAILY LEDGER */}
        {tab === 'ledger' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleAddEntry}
              className="lg:col-span-5 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div>
                <h2 className="font-display font-bold text-xl text-white">
                  Record Daily Entry
                </h2>
                <p className="text-sm text-[#B3B3B3] mt-0.5">
                  Log kiosk sales, stock, rent, or owner salary. Closed months are locked.
                </p>
              </div>

              <div>
                <label htmlFor="entry-date" className="block text-sm font-medium text-white mb-1.5">
                  Date
                </label>
                <input
                  id="entry-date"
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
                />
                {closedMonthKeys.has(entryDate.slice(0, 7)) && (
                  <p className="text-xs text-[#F87171] mt-1.5">
                    {formatMonthLabel(entryDate.slice(0, 7))} is closed and locked. Pick an open month or use Log Correction under Months.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="entry-cat" className="block text-sm font-medium text-white mb-1.5">
                  Category
                </label>
                <select
                  id="entry-cat"
                  value={entryCategory}
                  onChange={(e) => setEntryCategory(e.target.value as EntryCategory)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
                >
                  <option value="sales">Sales</option>
                  <option value="ingredients_packaging">Ingredients &amp; Packaging</option>
                  <option value="rent_other">Rent &amp; Other Costs</option>
                  <option value="owner_salary">Owner&apos;s Salary</option>
                </select>
              </div>

              <div>
                <label htmlFor="entry-amount" className="block text-sm font-medium text-white mb-1.5">
                  Amount (KSh)
                </label>
                <input
                  id="entry-amount"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="e.g. 14500"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white placeholder:text-[#737373] text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="entry-notes" className="block text-sm font-medium text-white mb-1.5">
                  Notes (optional)
                </label>
                <input
                  id="entry-notes"
                  type="text"
                  maxLength={240}
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="e.g. Potatoes, oil, kraft cones"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white placeholder:text-[#737373] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || closedMonthKeys.has(entryDate.slice(0, 7))}
                className="w-full min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? 'Saving…' : 'Save Entry'}</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#2E2E2E]">
                <div>
                  <h2 className="font-display font-bold text-xl text-white">Recorded Entries</h2>
                  <p className="text-sm text-[#B3B3B3] mt-0.5 tabular-nums">
                    {filteredEntries.length} ledger item{filteredEntries.length === 1 ? '' : 's'}
                  </p>
                </div>
                <select
                  aria-label="Filter entries by month"
                  value={entryFilterMonth}
                  onChange={(e) => setEntryFilterMonth(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-black border border-[#2E2E2E] text-sm text-white"
                >
                  <option value="all">All months</option>
                  {entryMonths.map((mk) => (
                    <option key={mk} value={mk}>
                      {formatMonthLabel(mk)}
                    </option>
                  ))}
                </select>
              </div>

              {filteredEntries.length === 0 ? (
                <p className="py-10 text-sm text-[#B3B3B3]">
                  No daily entries recorded yet. Use the form to log today&apos;s sales or costs.
                </p>
              ) : (
                <ul className="divide-y divide-[#2E2E2E]">
                  {filteredEntries.map((e) => {
                    const isLocked = closedMonthKeys.has(e.monthKey);
                    const isSale = e.category === 'sales';
                    return (
                      <li
                        key={e.id}
                        className="py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-white">
                              {CATEGORY_LABELS[e.category]}
                            </span>
                            <span className="text-xs text-[#B3B3B3]">
                              · {formatDateLabel(e.entryDate)}
                              {e.isSample ? ' · Sample' : ''}
                            </span>
                          </div>
                          {e.notes && (
                            <p className="text-xs text-[#B3B3B3] mt-0.5 truncate">{e.notes}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`font-display font-bold text-base tabular-nums ${
                              isSale ? 'text-[#4ADE80]' : 'text-white'
                            }`}
                          >
                            {isSale ? '+' : '−'}
                            {formatKsh(e.amountKsh)}
                          </span>
                          {!isLocked ? (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleDeleteEntry(e.id)}
                              aria-label="Delete entry"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#B3B3B3] hover:text-[#F87171] hover:bg-white/5 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <Lock className="w-4 h-4 text-[#737373]" aria-label="Locked" />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: INVESTORS & SHARES */}
        {tab === 'investors' && (
          <section className="space-y-6">
            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display font-bold text-xl text-white">
                    Share Structure (100 Shares Total)
                  </h2>
                  <p className="text-sm text-[#B3B3B3] mt-1 tabular-nums">
                    Owner: 50 · Assigned: {capTable.assignedInvestorShares} · Available: {capTable.availableInvestorShares} · Price: KSh 1,000 / share
                  </p>
                </div>
                <button
                  type="button"
                  disabled={
                    capTable.availableInvestorShares <= 0 ||
                    capTable.investorCount >= BUSINESS_RULES.MAX_INVESTORS
                  }
                  onClick={() => setInviteOpen(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Investor</span>
                </button>
              </div>

              <div className="mt-5 h-3.5 w-full rounded-full bg-black overflow-hidden flex border border-[#2E2E2E]">
                <div
                  style={{ width: `${ownerPct}%` }}
                  className="bg-white/85 h-full"
                  title="Owner shares: 50"
                />
                <div
                  style={{ width: `${investorPct}%` }}
                  className="bg-[#FFC400] h-full"
                  title={`Assigned investor shares: ${capTable.assignedInvestorShares}`}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#B3B3B3] tabular-nums">
                <span>Owner held: 50 shares</span>
                <span className="text-[#FFC400]">
                  Investors held: {capTable.assignedInvestorShares} shares ({formatKsh(capTable.totalCapitalRaisedKsh)} invested)
                </span>
                <span>Open investor pool: {capTable.availableInvestorShares} shares</span>
              </div>
            </div>

            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="pb-4 border-b border-[#2E2E2E]">
                <h2 className="font-display font-bold text-xl text-white">
                  Invited Investors ({investors.length} / {BUSINESS_RULES.MAX_INVESTORS})
                </h2>
                <p className="text-sm text-[#B3B3B3] mt-0.5">
                  Each investor can view only their own profile, shares, and payouts when signed in with their invited email.
                </p>
              </div>

              {investors.length === 0 ? (
                <p className="py-10 text-sm text-[#B3B3B3]">
                  No investors added yet. Click Add Investor to invite someone and assign shares.
                </p>
              ) : (
                <div className="divide-y divide-[#2E2E2E]">
                  {investors.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-lg text-white">
                            {inv.fullName}
                          </span>
                          <span className="text-xs text-[#B3B3B3]">
                            · {inv.isActive ? 'Active' : 'Paused'}
                            {inv.isSample ? ' · Sample data' : ''}
                          </span>
                        </div>
                        <p className="text-sm text-[#B3B3B3] mt-0.5 truncate">
                          {inv.email}
                          {inv.phone ? ` · ${inv.phone}` : ''}
                        </p>
                        <p className="text-xs text-[#B3B3B3] mt-1 tabular-nums">
                          {inv.sharesHeld} shares ({formatKsh(inv.amountInvestedKsh)}) · Allocated {formatKshSmart(inv.totalAllocatedKsh)} · Paid {formatKshSmart(inv.totalPaidKsh)} ·{' '}
                          <span className={inv.pendingPayoutKsh > 0 ? 'text-[#FFC400]' : ''}>
                            Pending {formatKshSmart(inv.pendingPayoutKsh)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewInvestor(inv.id)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] hover:border-[#FFC400] text-sm font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Eye className="w-4 h-4 text-[#FFC400]" />
                          <span>Preview Screen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditInvestor(inv)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] hover:border-white/40 text-sm font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Pencil className="w-4 h-4" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: MONTHS, CLOSE & CORRECTION LOG */}
        {tab === 'months' && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {months.length === 0 ? (
                <div className="md:col-span-2 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-8 text-sm text-[#B3B3B3]">
                  Record daily entries to create your first monthly period.
                </div>
              ) : (
                months.map((m) => (
                  <article
                    key={m.monthKey}
                    className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#2E2E2E]">
                        <div>
                          <h2 className="font-display font-bold text-xl text-white">
                            {formatMonthLabel(m.monthKey)}
                          </h2>
                          <p className="text-xs text-[#B3B3B3] mt-0.5 flex items-center gap-1.5">
                            {m.status === 'closed' ? (
                              <>
                                <Lock className="w-3.5 h-3.5 text-[#FFC400]" />
                                <span className="text-white font-medium">Closed &amp; Locked</span>
                              </>
                            ) : (
                              <span>Open (hidden from investors)</span>
                            )}
                            {m.isSample && <span>· Sample data</span>}
                          </p>
                        </div>
                        <span className="font-display font-extrabold text-lg text-[#FFC400] tabular-nums whitespace-nowrap">
                          {formatKshSmart(m.payoutPerShareKsh)} / share
                        </span>
                      </div>

                      <dl className="divide-y divide-[#2E2E2E] text-sm tabular-nums mt-1">
                        <div className="py-2.5 flex justify-between gap-4">
                          <dt className="text-[#B3B3B3]">Sales</dt>
                          <dd className="text-white font-medium">{formatKsh(m.totalSalesKsh)}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-4">
                          <dt className="text-[#B3B3B3]">Ingredients &amp; Packaging</dt>
                          <dd className="text-white">−{formatKsh(m.ingredientsPackagingKsh)}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-4">
                          <dt className="text-[#B3B3B3]">Rent &amp; Other Costs</dt>
                          <dd className="text-white">−{formatKsh(m.rentOtherKsh)}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-4">
                          <dt className="text-[#B3B3B3]">Owner&apos;s Salary</dt>
                          <dd className="text-white">−{formatKsh(m.ownerSalaryKsh)}</dd>
                        </div>
                        <div className="py-3 flex justify-between gap-4 text-base">
                          <dt className="font-bold text-white">
                            {m.netProfitKsh >= 0 ? 'Net Profit' : 'Net Loss'}
                          </dt>
                          <dd
                            className={`font-display font-extrabold ${
                              m.netProfitKsh >= 0 ? 'text-[#FFC400]' : 'text-[#F87171]'
                            }`}
                          >
                            {formatKsh(m.netProfitKsh)}
                          </dd>
                        </div>
                        {m.priorLossCarryforwardKsh > 0 && (
                          <div className="py-2.5 flex justify-between gap-4">
                            <dt className="text-[#B3B3B3]">Prior Loss Brought In</dt>
                            <dd className="text-[#F87171] font-medium">
                              −{formatKsh(m.priorLossCarryforwardKsh)}
                            </dd>
                          </div>
                        )}
                        <div className="py-2.5 flex justify-between gap-4">
                          <dt className="text-[#B3B3B3]">
                            {m.closingLossCarryforwardKsh > 0
                              ? 'Loss Carried Forward'
                              : 'Distributable Profit'}
                          </dt>
                          <dd
                            className={`font-semibold ${
                              m.closingLossCarryforwardKsh > 0 ? 'text-[#F87171]' : 'text-white'
                            }`}
                          >
                            {m.closingLossCarryforwardKsh > 0
                              ? formatKsh(m.closingLossCarryforwardKsh)
                              : formatKsh(m.distributableProfitKsh)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {m.status === 'open' ? (
                      <button
                        type="button"
                        onClick={() => setClosingMonth(m)}
                        className="w-full min-h-[46px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm transition-colors"
                      >
                        Review &amp; Close Month
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openCorrection(m)}
                        className="w-full min-h-[44px] rounded-xl bg-black border border-[#2E2E2E] hover:border-[#FFC400] text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                      >
                        <FileEdit className="w-4 h-4 text-[#FFC400]" />
                        <span>Log Correction</span>
                      </button>
                    )}
                  </article>
                ))
              )}
            </div>

            {/* Correction & Audit Log */}
            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="pb-4 border-b border-[#2E2E2E]">
                <h2 className="font-display font-bold text-xl text-white">
                  Audit &amp; Correction Log
                </h2>
                <p className="text-sm text-[#B3B3B3] mt-0.5">
                  Permanent record of closed months, corrections, share changes, and recorded payouts.
                </p>
              </div>
              {correctionLogs.length === 0 ? (
                <p className="py-8 text-sm text-[#B3B3B3]">No events logged yet.</p>
              ) : (
                <ul className="divide-y divide-[#2E2E2E]">
                  {correctionLogs.map((log) => (
                    <li key={log.id} className="py-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {ACTION_LABELS[log.actionType] || log.actionType} ·{' '}
                          {formatMonthLabel(log.monthKey, true)}
                          {log.isSample ? ' · Sample' : ''}
                        </span>
                        <span className="text-xs text-[#B3B3B3] tabular-nums">
                          {new Date(log.createdAt).toLocaleDateString('en-KE', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-[#B3B3B3]">{log.reason}</p>
                      {(log.previousValue || log.newValue) && (
                        <p className="text-xs text-[#8E8E8E] tabular-nums">
                          {log.previousValue} → {log.newValue} · by {log.actorEmail}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* TAB 4: PAYOUTS */}
        {tab === 'payouts' && (
          <section className="space-y-4">
            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-4 sm:p-5 text-sm text-[#B3B3B3]">
              This app does not send money. Transfer funds manually via M-Pesa, then mark each payout as paid with the transfer date and M-Pesa reference.
            </div>

            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#2E2E2E]">
                <div>
                  <h2 className="font-display font-bold text-xl text-white">Investor Payouts</h2>
                  <p className="text-sm text-[#B3B3B3] mt-0.5 tabular-nums">
                    Pending: {formatKshSmart(payoutSummary.pendingTotalKsh)} · Paid:{' '}
                    {formatKshSmart(payoutSummary.paidTotalKsh)}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-black border border-[#2E2E2E] rounded-xl self-start">
                  {(['all', 'pending', 'paid'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setPayoutFilter(f)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
                        payoutFilter === f
                          ? 'bg-[#2A2A2A] text-white'
                          : 'text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredPayouts.length === 0 ? (
                <p className="py-10 text-sm text-[#B3B3B3]">
                  No payouts match this filter yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#2E2E2E]">
                  {filteredPayouts.map((p) => (
                    <li
                      key={p.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-lg text-white">
                            {p.investorName || 'Investor'}
                          </span>
                          <span className="text-xs text-[#B3B3B3]">
                            · {formatMonthLabel(p.monthKey, true)}
                            {p.isSample ? ' · Sample' : ''}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#B3B3B3] mt-0.5 tabular-nums">
                          {p.sharesSnapshot} shares × {formatKshSmart(p.payoutPerShareKsh)}
                          {p.investorPhone ? ` · ${p.investorPhone}` : ''}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs flex-wrap">
                          {p.status === 'paid' ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[#4ADE80] font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Paid {formatDateLabel(p.paidDate)}
                              </span>
                              {p.mpesaReference && (
                                <span className="font-mono text-white">
                                  Ref: {p.mpesaReference}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#FFC400] font-semibold">
                              <Clock className="w-3.5 h-3.5" />
                              Pending M-Pesa transfer
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <span className="font-display font-extrabold text-2xl text-[#FFC400] tabular-nums">
                          {formatKshSmart(p.amountKsh)}
                        </span>
                        {p.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => openMarkPaid(p)}
                            className="min-h-[42px] px-4 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm transition-colors whitespace-nowrap"
                          >
                            Mark as Paid
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Owner navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#141414] border-t border-[#2E2E2E] pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
                  active ? 'text-[#FFC400]' : 'text-[#B3B3B3]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-semibold whitespace-nowrap">
                  {t.id === 'ledger' ? 'Ledger' : t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Add Investor Sheet */}
      <ModalSheet
        open={inviteOpen}
        title="Add Investor & Assign Shares"
        subtitle={`${capTable.availableInvestorShares} of 50 investor shares remaining at KSh 1,000 each.`}
        onClose={() => setInviteOpen(false)}
      >
        <form onSubmit={handleInviteInvestor} className="space-y-4">
          <div>
            <label htmlFor="inv-name" className="block text-sm font-medium text-white mb-1.5">
              Full name
            </label>
            <input
              id="inv-name"
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder="e.g. Samuel Njoroge"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-email" className="block text-sm font-medium text-white mb-1.5">
              Login email (invite-only)
            </label>
            <input
              id="inv-email"
              type="email"
              required
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="samuel@example.com"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="inv-phone" className="block text-sm font-medium text-white mb-1.5">
                M-Pesa phone
              </label>
              <input
                id="inv-phone"
                type="tel"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
                placeholder="+254 7..."
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-shares" className="block text-sm font-medium text-white mb-1.5">
                Shares (max {capTable.availableInvestorShares})
              </label>
              <input
                id="inv-shares"
                type="number"
                min={1}
                max={Math.max(1, capTable.availableInvestorShares)}
                step={1}
                required
                value={invShares}
                onChange={(e) => setInvShares(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label htmlFor="inv-date" className="block text-sm font-medium text-white mb-1.5">
              Joined date
            </label>
            <input
              id="inv-date"
              type="date"
              required
              value={invJoinedDate}
              onChange={(e) => setInvJoinedDate(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
            />
          </div>
          <p className="text-sm text-[#FFC400] font-semibold tabular-nums">
            Capital contribution: {formatKsh(Math.max(0, Number(invShares) || 0) * 1000)}
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm transition-colors"
          >
            {submitting ? 'Saving…' : 'Invite Investor'}
          </button>
        </form>
      </ModalSheet>

      {/* Edit Investor Sheet */}
      <ModalSheet
        open={Boolean(editingInvestor)}
        title="Edit Investor"
        subtitle={editingInvestor ? editingInvestor.email : undefined}
        onClose={() => setEditingInvestor(null)}
      >
        {editingInvestor && (
          <form onSubmit={handleUpdateInvestor} className="space-y-4">
            <div>
              <label htmlFor="edit-name" className="block text-sm font-medium text-white mb-1.5">
                Full name
              </label>
              <input
                id="edit-name"
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-phone" className="block text-sm font-medium text-white mb-1.5">
                  M-Pesa phone
                </label>
                <input
                  id="edit-phone"
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-shares" className="block text-sm font-medium text-white mb-1.5">
                  Shares held
                </label>
                <input
                  id="edit-shares"
                  type="number"
                  min={1}
                  max={capTable.availableInvestorShares + editingInvestor.sharesHeld}
                  step={1}
                  required
                  value={editShares}
                  onChange={(e) => setEditShares(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm tabular-nums"
                />
              </div>
            </div>
            <label className="flex items-center gap-3 min-h-[44px] text-sm text-white cursor-pointer">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="w-5 h-5 accent-[#FFC400]"
              />
              <span>Account can sign in to view dashboard</span>
            </label>
            <div>
              <label htmlFor="edit-reason" className="block text-sm font-medium text-white mb-1.5">
                Note for audit log (optional)
              </label>
              <input
                id="edit-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g. Purchased 2 additional shares"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm transition-colors"
            >
              {submitting ? 'Saving…' : 'Save Changes'}
            </button>
          </form>
        )}
      </ModalSheet>

      {/* Review & Close Month Sheet */}
      <ModalSheet
        open={Boolean(closingMonth)}
        title={closingMonth ? `Close ${formatMonthLabel(closingMonth.monthKey)}?` : 'Close Month'}
        subtitle="Once closed, entries for this month are permanently locked and payouts are created."
        onClose={() => setClosingMonth(null)}
      >
        {closingMonth && (
          <div className="space-y-5">
            <dl className="divide-y divide-[#2E2E2E] text-sm tabular-nums bg-black border border-[#2E2E2E] rounded-xl px-4">
              <div className="py-3 flex justify-between">
                <dt className="text-[#B3B3B3]">Net Profit / Loss</dt>
                <dd
                  className={`font-bold ${
                    closingMonth.netProfitKsh >= 0 ? 'text-white' : 'text-[#F87171]'
                  }`}
                >
                  {formatKsh(closingMonth.netProfitKsh)}
                </dd>
              </div>
              <div className="py-3 flex justify-between">
                <dt className="text-[#B3B3B3]">Prior Loss Recovered</dt>
                <dd className="text-white">{formatKsh(closingMonth.priorLossCarryforwardKsh)}</dd>
              </div>
              <div className="py-3 flex justify-between">
                <dt className="text-[#B3B3B3]">Distributable Profit</dt>
                <dd className="font-bold text-[#FFC400]">
                  {formatKsh(closingMonth.distributableProfitKsh)}
                </dd>
              </div>
              <div className="py-3 flex justify-between">
                <dt className="text-[#B3B3B3]">Payout per Share (÷ 100)</dt>
                <dd className="font-bold text-[#FFC400]">
                  {formatKshSmart(closingMonth.payoutPerShareKsh)}
                </dd>
              </div>
            </dl>

            {closingMonth.distributableProfitKsh > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#B3B3B3]">
                  Pending payouts to be created ({investors.length} investor{investors.length === 1 ? '' : 's'}):
                </p>
                <ul className="divide-y divide-[#2E2E2E] text-sm tabular-nums">
                  {investors.map((inv) => (
                    <li key={inv.id} className="py-2 flex justify-between">
                      <span className="text-white">
                        {inv.fullName} ({inv.sharesHeld} shares)
                      </span>
                      <span className="font-semibold text-[#FFC400]">
                        {formatKshSmart(inv.sharesHeld * closingMonth.payoutPerShareKsh)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-[#F87171]">
                No payouts will be created. Loss carryforward of{' '}
                {formatKsh(closingMonth.closingLossCarryforwardKsh)} will roll into the next month.
              </p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setClosingMonth(null)}
                className="flex-1 min-h-[48px] rounded-xl bg-black border border-[#2E2E2E] text-white font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCloseMonthConfirm}
                className="flex-1 min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm"
              >
                {submitting ? 'Closing…' : 'Confirm & Lock'}
              </button>
            </div>
          </div>
        )}
      </ModalSheet>

      {/* Log Correction Sheet */}
      <ModalSheet
        open={Boolean(correctingMonth)}
        title={
          correctingMonth
            ? `Log Correction · ${formatMonthLabel(correctingMonth.monthKey, true)}`
            : 'Log Correction'
        }
        subtitle="Closed statements stay immutable. Adjustments are logged permanently and carried into the earliest open month."
        onClose={() => setCorrectingMonth(null)}
      >
        <form onSubmit={handleLogCorrection} className="space-y-4">
          <div>
            <label htmlFor="corr-cat" className="block text-sm font-medium text-white mb-1.5">
              Category corrected
            </label>
            <select
              id="corr-cat"
              value={corrCategory}
              onChange={(e) => setCorrCategory(e.target.value as EntryCategory)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
            >
              <option value="sales">Sales</option>
              <option value="ingredients_packaging">Ingredients &amp; Packaging</option>
              <option value="rent_other">Rent &amp; Other Costs</option>
              <option value="owner_salary">Owner&apos;s Salary</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="corr-dir" className="block text-sm font-medium text-white mb-1.5">
                Adjustment type
              </label>
              <select
                id="corr-dir"
                value={corrDirection}
                onChange={(e) => setCorrDirection(e.target.value as 'add' | 'reduce')}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
              >
                <option value="add">Missed / Add (+)</option>
                <option value="reduce">Overstated / Reduce (−)</option>
              </select>
            </div>
            <div>
              <label htmlFor="corr-amt" className="block text-sm font-medium text-white mb-1.5">
                Amount (KSh)
              </label>
              <input
                id="corr-amt"
                type="number"
                min={1}
                step={1}
                required
                value={corrAmount}
                onChange={(e) => setCorrAmount(e.target.value)}
                placeholder="e.g. 1200"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label htmlFor="corr-reason" className="block text-sm font-medium text-white mb-1.5">
              Reason (required)
            </label>
            <textarea
              id="corr-reason"
              rows={3}
              required
              minLength={5}
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Explain the receipt or discrepancy found after closing."
              className="w-full p-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm resize-none"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm"
          >
            {submitting ? 'Logging…' : 'Save Correction to Log'}
          </button>
        </form>
      </ModalSheet>

      {/* Mark Payout Paid Sheet */}
      <ModalSheet
        open={Boolean(payingPayout)}
        title="Mark Payout as Paid"
        subtitle={
          payingPayout
            ? `${payingPayout.investorName || 'Investor'} · ${formatKshSmart(payingPayout.amountKsh)} · ${formatMonthLabel(payingPayout.monthKey)}`
            : undefined
        }
        onClose={() => setPayingPayout(null)}
      >
        <form onSubmit={handleMarkPaid} className="space-y-4">
          <p className="text-xs text-[#B3B3B3]">
            This app does not send money. Confirm only after completing the M-Pesa transfer.
          </p>
          <div>
            <label htmlFor="paid-date" className="block text-sm font-medium text-white mb-1.5">
              Transfer date
            </label>
            <input
              id="paid-date"
              type="date"
              required
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white text-sm"
            />
          </div>
          <div>
            <label htmlFor="mpesa-ref" className="block text-sm font-medium text-white mb-1.5">
              M-Pesa reference code
            </label>
            <input
              id="mpesa-ref"
              type="text"
              required
              minLength={6}
              maxLength={20}
              value={mpesaRef}
              onChange={(e) => setMpesaRef(e.target.value.toUpperCase())}
              placeholder="e.g. SLK849302X"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-black border border-[#2E2E2E] text-white font-mono uppercase text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#FFC400] hover:bg-[#FFD133] disabled:opacity-50 text-black font-bold text-sm"
          >
            {submitting ? 'Saving…' : 'Confirm Paid Record'}
          </button>
        </form>
      </ModalSheet>

      {/* Clear Sample Data Confirmation */}
      <ModalSheet
        open={clearSampleOpen}
        title="Clear Sample Data?"
        subtitle="Removes all clearly labelled sample investors, months, entries, and payouts so you can start with live 2M Bites records. Your owner login stays intact."
        onClose={() => setClearSampleOpen(false)}
      >
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setClearSampleOpen(false)}
            className="flex-1 min-h-[48px] rounded-xl bg-black border border-[#2E2E2E] text-white font-semibold text-sm"
          >
            Keep Sample Data
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleClearSampleData}
            className="flex-1 min-h-[48px] rounded-xl bg-[#F87171] hover:bg-[#ef4444] disabled:opacity-50 text-black font-bold text-sm"
          >
            {submitting ? 'Clearing…' : 'Clear Sample Data'}
          </button>
        </div>
      </ModalSheet>

      {/* Save Backup to Phone */}
      <ModalSheet
        open={backupOpen}
        title="Save Records to Your Phone"
        subtitle="Download a complete copy of all 2M Bites monthly totals, investors, payouts, and daily entries to your device."
        onClose={() => setBackupOpen(false)}
      >
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              downloadAdminCsvBackup(data);
              setBackupOpen(false);
              notify('success', 'Spreadsheet backup (CSV) saved to your downloads.');
            }}
            className="w-full min-h-[50px] px-4 rounded-xl bg-[#FFC400] hover:bg-[#FFD133] text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download Spreadsheet (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadAdminJsonBackup(data);
              setBackupOpen(false);
              notify('success', 'Full archive backup (JSON) saved to your downloads.');
            }}
            className="w-full min-h-[50px] px-4 rounded-xl bg-black border border-[#2E2E2E] hover:border-[#FFC400] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4 text-[#FFC400]" />
            <span>Download Full Archive (JSON)</span>
          </button>
          <p className="text-xs text-[#B3B3B3] pt-1 leading-relaxed">
            Your live database stays safely synced in the cloud so invited investors always see closed monthly numbers and payouts from their phones.
          </p>
        </div>
      </ModalSheet>
    </div>
  );
}
