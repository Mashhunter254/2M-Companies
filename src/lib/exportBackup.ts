import type { AdminOverviewDTO, InvestorDashboardDTO } from './types.ts';
import { CATEGORY_LABELS } from './types.ts';
import { getTodayIso } from './format.ts';

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Guard spreadsheet apps against formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadAdminJsonBackup(data: AdminOverviewDTO) {
  const payload = {
    app: '2M Bites Investor Dashboard',
    currency: 'KSh',
    exportedAt: new Date().toISOString(),
    ...data,
  };
  triggerDownload(
    `2m-bites-backup-${getTodayIso()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}

export function downloadAdminCsvBackup(data: AdminOverviewDTO) {
  const lines: string[] = [];

  lines.push('2M BITES MONTHLY SUMMARY (KSh)');
  lines.push(
    [
      'Month',
      'Status',
      'Sales',
      'Ingredients & Packaging',
      'Rent & Other Costs',
      "Owner's Salary",
      'Net Profit/Loss',
      'Prior Loss Carryforward',
      'Distributable Profit',
      'Closing Loss Carryforward',
      'Payout Per Share',
      'Sample Data',
    ]
      .map(csvCell)
      .join(','),
  );
  for (const m of data.months) {
    lines.push(
      [
        m.monthKey,
        m.status,
        m.totalSalesKsh,
        m.ingredientsPackagingKsh,
        m.rentOtherKsh,
        m.ownerSalaryKsh,
        m.netProfitKsh,
        m.priorLossCarryforwardKsh,
        m.distributableProfitKsh,
        m.closingLossCarryforwardKsh,
        m.payoutPerShareKsh.toFixed(2),
        m.isSample ? 'Yes' : 'No',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('INVESTORS');
  lines.push(
    ['Name', 'Email', 'Phone', 'Shares', 'Invested KSh', 'Allocated KSh', 'Paid KSh', 'Pending KSh', 'Active', 'Sample Data']
      .map(csvCell)
      .join(','),
  );
  for (const i of data.investors) {
    lines.push(
      [
        i.fullName,
        i.email,
        i.phone,
        i.sharesHeld,
        i.amountInvestedKsh,
        i.totalAllocatedKsh.toFixed(2),
        i.totalPaidKsh.toFixed(2),
        i.pendingPayoutKsh.toFixed(2),
        i.isActive ? 'Yes' : 'No',
        i.isSample ? 'Yes' : 'No',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('PAYOUTS');
  lines.push(
    ['Month', 'Investor', 'Shares', 'Per Share KSh', 'Amount KSh', 'Status', 'Paid Date', 'M-Pesa Ref', 'Sample Data']
      .map(csvCell)
      .join(','),
  );
  for (const p of data.payouts) {
    lines.push(
      [
        p.monthKey,
        p.investorName ?? '',
        p.sharesSnapshot,
        p.payoutPerShareKsh.toFixed(2),
        p.amountKsh.toFixed(2),
        p.status,
        p.paidDate ?? '',
        p.mpesaReference ?? '',
        p.isSample ? 'Yes' : 'No',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('DAILY ENTRIES');
  lines.push(['Date', 'Month', 'Category', 'Amount KSh', 'Notes', 'Sample Data'].map(csvCell).join(','));
  for (const e of data.entries) {
    lines.push(
      [
        e.entryDate,
        e.monthKey,
        CATEGORY_LABELS[e.category],
        e.amountKsh,
        e.notes,
        e.isSample ? 'Yes' : 'No',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  triggerDownload(
    `2m-bites-records-${getTodayIso()}.csv`,
    lines.join('\r\n'),
    'text/csv;charset=utf-8',
  );
}

export function downloadInvestorStatementCsv(data: InvestorDashboardDTO) {
  const lines: string[] = [];
  lines.push('2M BITES INVESTOR STATEMENT (KSh)');
  lines.push(`Investor,${csvCell(data.investor.fullName)}`);
  lines.push(`Shares Held,${csvCell(data.investor.sharesHeld)}`);
  lines.push(`Amount Invested KSh,${csvCell(data.investor.amountInvestedKsh)}`);
  lines.push(`Pending Payout KSh,${csvCell(data.summary.pendingPayoutKsh.toFixed(2))}`);
  lines.push(`Total Profit Allocated KSh,${csvCell(data.summary.totalProfitAllocatedKsh.toFixed(2))}`);
  lines.push(`Total Paid KSh,${csvCell(data.summary.totalPaidKsh.toFixed(2))}`);
  lines.push(
    `Notice,${csvCell('Payouts depend on actual profit and are not guaranteed. You may lose some or all of your investment.')}`,
  );

  lines.push('');
  lines.push('PAYOUT HISTORY');
  lines.push(['Month', 'Shares', 'Per Share KSh', 'Amount KSh', 'Status', 'Paid Date', 'M-Pesa Ref'].map(csvCell).join(','));
  for (const p of data.payouts) {
    lines.push(
      [
        p.monthKey,
        p.sharesSnapshot,
        p.payoutPerShareKsh.toFixed(2),
        p.amountKsh.toFixed(2),
        p.status,
        p.paidDate ?? '',
        p.mpesaReference ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('CLOSED MONTHLY KIOSK TOTALS (KSh)');
  lines.push(['Month', 'Sales', 'Ingredients & Packaging', 'Rent & Other Costs', "Owner's Salary", 'Net Profit/Loss', 'Per Share KSh'].map(csvCell).join(','));
  for (const m of data.closedMonths) {
    lines.push(
      [
        m.monthKey,
        m.totalSalesKsh,
        m.ingredientsPackagingKsh,
        m.rentOtherKsh,
        m.ownerSalaryKsh,
        m.netProfitKsh,
        m.payoutPerShareKsh.toFixed(2),
      ]
        .map(csvCell)
        .join(','),
    );
  }

  triggerDownload(
    `2m-bites-statement-${getTodayIso()}.csv`,
    lines.join('\r\n'),
    'text/csv;charset=utf-8',
  );
}
