import { useState } from 'react';
import { Wallet, History, CheckCircle2, Clock, TrendingDown, Download } from 'lucide-react';
import { BrandHeader } from './BrandHeader.tsx';
import { InvestorNotice } from './InvestorNotice.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { downloadInvestorStatementCsv } from '../lib/exportBackup.ts';
import type { InvestorDashboardDTO } from '../lib/types.ts';
import { formatDateLabel, formatKsh, formatKshSmart, formatMonthLabel } from '../lib/format.ts';

interface InvestorViewProps {
  data: InvestorDashboardDTO;
  onSignOut: () => void;
  onBackToAdmin?: () => void;
}

export function InvestorView({ data, onSignOut, onBackToAdmin }: InvestorViewProps) {
  const [tab, setTab] = useState<'overview' | 'history'>('overview');
  const { investor, summary, latestClosedMonth, closedMonths, payouts, isPreview, hasSampleData } =
    data;

  const metaParts: string[] = [];
  if (isPreview) metaParts.push('Admin preview (read-only)');
  if (hasSampleData) metaParts.push('Sample data');
  metaParts.push(`Joined ${formatDateLabel(investor.joinedDate)}`);

  return (
    <div className="min-h-dvh bg-black text-white flex flex-col pb-24 md:pb-12">
      <BrandHeader
        userName={investor.fullName}
        roleLabel="Investor"
        onSignOut={onSignOut}
        onBackToAdmin={onBackToAdmin}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
        {/* Greeting & Quiet Metadata */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[#B3B3B3]">
              {metaParts.join(' · ')}
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-white tracking-tight mt-1">
              {investor.fullName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadInvestorStatementCsv(data)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] hover:border-[#FFC400] text-sm font-semibold text-white transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#FFC400]" />
              <span>Save Statement</span>
            </button>
            <PWAInstallButton variant="subtle" />

            {/* Desktop segmented tabs */}
            <div className="hidden md:flex items-center gap-1 p-1 bg-[#1C1C1C] border border-[#2E2E2E] rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  tab === 'overview'
                    ? 'bg-[#FFC400] text-black'
                    : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  tab === 'history'
                    ? 'bg-[#FFC400] text-black'
                    : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                Payout History
              </button>
            </div>
          </div>
        </div>

        {/* Mandatory Notice on every investor screen */}
        <InvestorNotice />

        {tab === 'overview' ? (
          <>
            {/* Pending Payout Hero Card (Large at Top) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
              <div className="lg:col-span-6 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-[#B3B3B3]">Pending Payout</p>
                  <p className="font-display font-black text-5xl sm:text-6xl text-[#FFC400] tabular-nums tracking-tight mt-2 leading-none">
                    {formatKshSmart(summary.pendingPayoutKsh)}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-[#2E2E2E] flex flex-wrap items-center justify-between gap-2 text-sm text-[#B3B3B3]">
                  <span>
                    {summary.pendingPayoutKsh > 0
                      ? 'Awaiting M-Pesa transfer from the owner'
                      : 'No pending payouts right now'}
                  </span>
                  <span className="text-white font-semibold tabular-nums">
                    {investor.sharesHeld} / 100 shares
                  </span>
                </div>
              </div>

              {/* 4 Core Investor Metrics */}
              <div className="lg:col-span-6 grid grid-cols-2 gap-4">
                <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 flex flex-col justify-between">
                  <p className="text-xs sm:text-sm text-[#B3B3B3]">Shares Held</p>
                  <div>
                    <p className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFC400] tabular-nums mt-2">
                      {investor.sharesHeld}
                    </p>
                    <p className="text-xs text-[#B3B3B3] mt-1 tabular-nums">
                      of 100 total kiosk shares
                    </p>
                  </div>
                </div>

                <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 flex flex-col justify-between">
                  <p className="text-xs sm:text-sm text-[#B3B3B3]">Amount Invested</p>
                  <div>
                    <p className="font-display font-extrabold text-2xl sm:text-3xl text-white tabular-nums mt-2">
                      {formatKsh(investor.amountInvestedKsh)}
                    </p>
                    <p className="text-xs text-[#B3B3B3] mt-1 tabular-nums">
                      KSh 1,000 per share
                    </p>
                  </div>
                </div>

                <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 flex flex-col justify-between">
                  <p className="text-xs sm:text-sm text-[#B3B3B3]">Total Profit Allocated</p>
                  <div>
                    <p className="font-display font-extrabold text-2xl sm:text-3xl text-white tabular-nums mt-2">
                      {formatKshSmart(summary.totalProfitAllocatedKsh)}
                    </p>
                    <p className="text-xs text-[#B3B3B3] mt-1">
                      Across closed months
                    </p>
                  </div>
                </div>

                <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 flex flex-col justify-between">
                  <p className="text-xs sm:text-sm text-[#B3B3B3]">Total Paid</p>
                  <div>
                    <p className="font-display font-extrabold text-2xl sm:text-3xl text-[#4ADE80] tabular-nums mt-2">
                      {formatKshSmart(summary.totalPaidKsh)}
                    </p>
                    <p className="text-xs text-[#B3B3B3] mt-1">
                      Recorded M-Pesa transfers
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Active Loss Carryforward Notice (if any) */}
            {summary.activeLossCarryforwardKsh > 0 && (
              <section className="bg-[#1C1C1C] border border-[#F87171]/40 rounded-2xl p-5 flex items-start gap-3">
                <TrendingDown className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    Loss carried forward: {formatKsh(summary.activeLossCarryforwardKsh)}
                  </h2>
                  <p className="text-sm text-[#B3B3B3] mt-1 leading-relaxed">
                    This kiosk loss must be recovered from future monthly profits before any new payouts are distributed.
                  </p>
                </div>
              </section>
            )}

            {/* Latest Closed Month Breakdown + Recent Payouts */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#2E2E2E]">
                  <div>
                    <h2 className="font-display font-bold text-xl text-white">
                      Latest Closed Month
                    </h2>
                    <p className="text-sm text-[#B3B3B3] mt-0.5">
                      {latestClosedMonth
                        ? `${formatMonthLabel(latestClosedMonth.monthKey)} · Closed${latestClosedMonth.isSample ? ' · Sample data' : ''}`
                        : 'No closed month yet'}
                    </p>
                  </div>
                  {latestClosedMonth && (
                    <span className="font-display font-bold text-lg text-[#FFC400] tabular-nums whitespace-nowrap">
                      {formatKshSmart(latestClosedMonth.payoutPerShareKsh)} / share
                    </span>
                  )}
                </div>

                {latestClosedMonth ? (
                  <dl className="divide-y divide-[#2E2E2E] mt-1">
                    <div className="py-3.5 flex items-center justify-between gap-4 text-sm sm:text-base">
                      <dt className="text-[#B3B3B3]">Sales</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        {formatKsh(latestClosedMonth.totalSalesKsh)}
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-center justify-between gap-4 text-sm sm:text-base">
                      <dt className="text-[#B3B3B3]">Ingredients &amp; Packaging</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        −{formatKsh(latestClosedMonth.ingredientsPackagingKsh)}
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-center justify-between gap-4 text-sm sm:text-base">
                      <dt className="text-[#B3B3B3]">Rent &amp; Other Costs</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        −{formatKsh(latestClosedMonth.rentOtherKsh)}
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-center justify-between gap-4 text-sm sm:text-base">
                      <dt className="text-[#B3B3B3]">Owner&apos;s Salary</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        −{formatKsh(latestClosedMonth.ownerSalaryKsh)}
                      </dd>
                    </div>
                    <div className="py-4 flex items-center justify-between gap-4">
                      <dt className="text-base font-bold text-white">
                        {latestClosedMonth.netProfitKsh >= 0 ? 'Net Profit' : 'Net Loss'}
                      </dt>
                      <dd
                        className={`font-display font-extrabold text-2xl tabular-nums ${
                          latestClosedMonth.netProfitKsh >= 0
                            ? 'text-[#FFC400]'
                            : 'text-[#F87171]'
                        }`}
                      >
                        {formatKsh(latestClosedMonth.netProfitKsh)}
                      </dd>
                    </div>
                    {latestClosedMonth.priorLossCarryforwardKsh > 0 && (
                      <div className="py-3.5 flex items-center justify-between gap-4 text-sm">
                        <dt className="text-[#B3B3B3]">Prior Loss Recovered</dt>
                        <dd className="font-semibold text-[#F87171] tabular-nums">
                          −{formatKsh(latestClosedMonth.priorLossCarryforwardKsh)}
                        </dd>
                      </div>
                    )}
                    <div className="py-3.5 flex items-center justify-between gap-4 text-sm">
                      <dt className="text-[#B3B3B3]">Distributable Profit (÷ 100 shares)</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        {formatKsh(latestClosedMonth.distributableProfitKsh)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="py-8 text-sm text-[#B3B3B3]">
                    Closed monthly kiosk statements will appear here once the owner closes a month.
                  </p>
                )}
              </div>

              {/* Recent Payouts Preview */}
              <div className="lg:col-span-5 bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#2E2E2E]">
                  <h2 className="font-display font-bold text-xl text-white">Payout History</h2>
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="min-h-[36px] text-sm font-semibold text-[#FFC400] hover:text-[#FFD133] transition-colors whitespace-nowrap"
                  >
                    View all
                  </button>
                </div>

                {payouts.length === 0 ? (
                  <p className="py-8 text-sm text-[#B3B3B3]">
                    No payouts have been allocated to your shares yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#2E2E2E] mt-1">
                    {payouts.slice(0, 4).map((p) => (
                      <li key={p.id} className="py-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-white">
                            {formatMonthLabel(p.monthKey)}
                          </p>
                          <p className="text-xs text-[#B3B3B3] mt-0.5 flex items-center gap-1.5 flex-wrap">
                            {p.status === 'paid' ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                                <span className="text-[#4ADE80] font-medium">Paid</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDateLabel(p.paidDate)}</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5 text-[#FFC400]" />
                                <span className="text-[#FFC400] font-medium">Pending</span>
                              </>
                            )}
                            {p.mpesaReference && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-white">{p.mpesaReference}</span>
                              </>
                            )}
                          </p>
                        </div>
                        <p className="font-display font-bold text-xl text-white tabular-nums shrink-0">
                          {formatKshSmart(p.amountKsh)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        ) : (
          /* Payout History & Closed Months Archive Tab */
          <section className="space-y-6">
            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="pb-4 border-b border-[#2E2E2E]">
                <h2 className="font-display font-bold text-xl text-white">Your Payout History</h2>
                <p className="text-sm text-[#B3B3B3] mt-0.5">
                  Status, M-Pesa transfer reference, and shares held when each month closed.
                </p>
              </div>

              {payouts.length === 0 ? (
                <p className="py-10 text-sm text-[#B3B3B3]">
                  No payouts created yet. Payouts appear automatically when a profitable month closes after any prior loss recovery.
                </p>
              ) : (
                <div className="divide-y divide-[#2E2E2E]">
                  {payouts.map((p) => (
                    <div
                      key={p.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-bold text-white">
                            {formatMonthLabel(p.monthKey)}
                          </span>
                          <span aria-hidden="true" className="text-[#737373]">
                            ·
                          </span>
                          {p.status === 'paid' ? (
                            <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#4ADE80]">
                              <CheckCircle2 className="w-4 h-4" />
                              Paid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#FFC400]">
                              <Clock className="w-4 h-4" />
                              Pending
                            </span>
                          )}
                          {p.isSample && (
                            <>
                              <span aria-hidden="true" className="text-[#737373]">
                                ·
                              </span>
                              <span className="text-xs text-[#B3B3B3]">Sample data</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-[#B3B3B3] mt-1 tabular-nums">
                          {p.sharesSnapshot} shares × {formatKshSmart(p.payoutPerShareKsh)} / share
                          {p.paidDate ? ` · Paid ${formatDateLabel(p.paidDate)}` : ''}
                        </p>
                        {p.mpesaReference && (
                          <p className="text-xs text-[#B3B3B3] mt-1">
                            M-Pesa Ref:{' '}
                            <span className="font-mono font-semibold text-white">
                              {p.mpesaReference}
                            </span>
                          </p>
                        )}
                      </div>
                      <p className="font-display font-extrabold text-2xl text-[#FFC400] tabular-nums shrink-0">
                        {formatKshSmart(p.amountKsh)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#1C1C1C] border border-[#2E2E2E] rounded-2xl p-5 sm:p-6">
              <div className="pb-4 border-b border-[#2E2E2E]">
                <h2 className="font-display font-bold text-xl text-white">
                  Closed Monthly Kiosk Totals
                </h2>
                <p className="text-sm text-[#B3B3B3] mt-0.5">
                  Open months stay private until reviewed and locked by the owner.
                </p>
              </div>
              {closedMonths.length === 0 ? (
                <p className="py-8 text-sm text-[#B3B3B3]">No closed months yet.</p>
              ) : (
                <div className="overflow-x-auto -mx-5 sm:-mx-6 px-5 sm:px-6">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="border-b border-[#2E2E2E] text-xs font-medium text-[#B3B3B3]">
                        <th className="py-3 pr-4">Month</th>
                        <th className="py-3 px-3 text-right">Sales</th>
                        <th className="py-3 px-3 text-right">Ingredients</th>
                        <th className="py-3 px-3 text-right">Rent &amp; Other</th>
                        <th className="py-3 px-3 text-right">Salary</th>
                        <th className="py-3 px-3 text-right">Net P/L</th>
                        <th className="py-3 pl-3 text-right">Per Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2E2E2E] text-sm tabular-nums">
                      {closedMonths.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3.5 pr-4 font-semibold text-white whitespace-nowrap">
                            {formatMonthLabel(m.monthKey, true)}
                            {m.isSample && (
                              <span className="ml-2 text-xs font-normal text-[#B3B3B3]">
                                Sample
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right text-white">
                            {formatKsh(m.totalSalesKsh)}
                          </td>
                          <td className="py-3.5 px-3 text-right text-[#B3B3B3]">
                            {formatKsh(m.ingredientsPackagingKsh)}
                          </td>
                          <td className="py-3.5 px-3 text-right text-[#B3B3B3]">
                            {formatKsh(m.rentOtherKsh)}
                          </td>
                          <td className="py-3.5 px-3 text-right text-[#B3B3B3]">
                            {formatKsh(m.ownerSalaryKsh)}
                          </td>
                          <td
                            className={`py-3.5 px-3 text-right font-bold ${
                              m.netProfitKsh >= 0 ? 'text-white' : 'text-[#F87171]'
                            }`}
                          >
                            {formatKsh(m.netProfitKsh)}
                          </td>
                          <td className="py-3.5 pl-3 text-right font-bold text-[#FFC400]">
                            {formatKshSmart(m.payoutPerShareKsh)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (60px height — well under 15% sticky cap with 56px top bar) */}
      <nav
        aria-label="Investor navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#141414] border-t border-[#2E2E2E] pb-safe"
      >
        <div className="grid grid-cols-2 h-[60px]">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              tab === 'overview' ? 'text-[#FFC400]' : 'text-[#B3B3B3]'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Overview</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
              tab === 'history' ? 'text-[#FFC400]' : 'text-[#B3B3B3]'
            }`}
          >
            <History className="w-5 h-5" />
            <span className="text-[11px] font-semibold">History</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
