import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  correctionLogs,
  dailyEntries,
  investors,
  monthlyPeriods,
  payouts,
  userRoles,
} from './schema.ts';
import {
  BUSINESS_RULES,
  type AdminOverviewDTO,
  type CorrectionLogDTO,
  type DailyEntryDTO,
  type EntryCategory,
  type InvestorDashboardDTO,
  type InvestorProfileDTO,
  type MonthStatus,
  type MonthlyPeriodDTO,
  type PayoutDTO,
  type PayoutStatus,
} from '../lib/types.ts';
import { getNextMonthKey } from '../lib/format.ts';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toMonthDTO(row: typeof monthlyPeriods.$inferSelect): MonthlyPeriodDTO {
  return {
    id: row.id,
    monthKey: row.monthKey,
    status: row.status as MonthStatus,
    totalSalesKsh: row.totalSalesKsh,
    ingredientsPackagingKsh: row.ingredientsPackagingKsh,
    rentOtherKsh: row.rentOtherKsh,
    ownerSalaryKsh: row.ownerSalaryKsh,
    netProfitKsh: row.netProfitKsh,
    priorLossCarryforwardKsh: row.priorLossCarryforwardKsh,
    distributableProfitKsh: row.distributableProfitKsh,
    closingLossCarryforwardKsh: row.closingLossCarryforwardKsh,
    payoutPerShareKsh: Number(row.payoutPerShareKsh),
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    closedBy: row.closedBy,
    isSample: row.isSample,
  };
}

function toPayoutDTO(
  row: typeof payouts.$inferSelect,
  investorName?: string,
  investorPhone?: string,
): PayoutDTO {
  return {
    id: row.id,
    monthlyPeriodId: row.monthlyPeriodId,
    monthKey: row.monthKey,
    investorId: row.investorId,
    investorName,
    investorPhone,
    sharesSnapshot: row.sharesSnapshot,
    payoutPerShareKsh: Number(row.payoutPerShareKsh),
    amountKsh: Number(row.amountKsh),
    status: row.status as PayoutStatus,
    paidDate: row.paidDate,
    mpesaReference: row.mpesaReference,
    markedPaidBy: row.markedPaidBy,
    isSample: row.isSample,
    createdAt: row.createdAt.toISOString(),
  };
}

function toEntryDTO(row: typeof dailyEntries.$inferSelect): DailyEntryDTO {
  return {
    id: row.id,
    entryDate: row.entryDate,
    monthKey: row.monthKey,
    category: row.category as EntryCategory,
    amountKsh: row.amountKsh,
    notes: row.notes,
    recordedBy: row.recordedBy,
    isSample: row.isSample,
    createdAt: row.createdAt.toISOString(),
  };
}

function toLogDTO(row: typeof correctionLogs.$inferSelect): CorrectionLogDTO {
  return {
    id: row.id,
    monthKey: row.monthKey,
    monthlyPeriodId: row.monthlyPeriodId,
    actionType: row.actionType,
    category: row.category,
    previousValue: row.previousValue,
    newValue: row.newValue,
    adjustmentKsh: row.adjustmentKsh,
    reason: row.reason,
    actorEmail: row.actorEmail,
    isSample: row.isSample,
    createdAt: row.createdAt.toISOString(),
  };
}

function sumEntriesForMonth(rows: Array<typeof dailyEntries.$inferSelect>) {
  let sales = 0;
  let ingredients = 0;
  let rent = 0;
  let salary = 0;
  for (const r of rows) {
    if (r.category === 'sales') sales += r.amountKsh;
    else if (r.category === 'ingredients_packaging') ingredients += r.amountKsh;
    else if (r.category === 'rent_other') rent += r.amountKsh;
    else if (r.category === 'owner_salary') salary += r.amountKsh;
  }
  const netProfit = sales - ingredients - rent - salary;
  return { sales, ingredients, rent, salary, netProfit };
}

function computeDistribution(netProfit: number, priorLossCarryforward: number) {
  const safePrior = Math.max(0, priorLossCarryforward);
  const effectiveBalance = netProfit - safePrior;
  if (effectiveBalance > 0) {
    return {
      distributableProfitKsh: effectiveBalance,
      closingLossCarryforwardKsh: 0,
      payoutPerShareKsh: round2(effectiveBalance / BUSINESS_RULES.TOTAL_SHARES),
    };
  }
  return {
    distributableProfitKsh: 0,
    closingLossCarryforwardKsh: Math.abs(effectiveBalance),
    payoutPerShareKsh: 0,
  };
}

// Recompute running open-month figures dynamically from daily_entries + latest closed loss carryforward.
async function getLatestClosedLossCarryforward(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db,
  beforeMonthKey?: string,
): Promise<number> {
  const rows = await tx
    .select()
    .from(monthlyPeriods)
    .where(eq(monthlyPeriods.status, 'closed'))
    .orderBy(desc(monthlyPeriods.monthKey));

  const target = beforeMonthKey
    ? rows.find((r) => r.monthKey < beforeMonthKey)
    : rows[0];

  return target ? target.closingLossCarryforwardKsh : 0;
}

export async function getInvestorDashboardData(
  investorId: number,
  isPreview = false,
): Promise<InvestorDashboardDTO> {
  try {
    const [inv] = await db
      .select()
      .from(investors)
      .where(eq(investors.id, investorId))
      .limit(1);

    if (!inv) {
      throw new Error('Investor profile not found.');
    }

    // Strictly closed months only!
    const closedRows = await db
      .select()
      .from(monthlyPeriods)
      .where(eq(monthlyPeriods.status, 'closed'))
      .orderBy(desc(monthlyPeriods.monthKey));

    // Strictly THIS investor's payouts only!
    const payoutRows = await db
      .select()
      .from(payouts)
      .where(eq(payouts.investorId, investorId))
      .orderBy(desc(payouts.monthKey), desc(payouts.id));

    let pendingPayoutKsh = 0;
    let totalPaidKsh = 0;
    let totalProfitAllocatedKsh = 0;

    for (const p of payoutRows) {
      const amt = Number(p.amountKsh);
      totalProfitAllocatedKsh += amt;
      if (p.status === 'pending') pendingPayoutKsh += amt;
      if (p.status === 'paid') totalPaidKsh += amt;
    }

    const latestClosed = closedRows.length > 0 ? toMonthDTO(closedRows[0]) : null;
    const hasSampleData =
      inv.isSample ||
      closedRows.some((m) => m.isSample) ||
      payoutRows.some((p) => p.isSample);

    return {
      isPreview,
      investor: {
        id: inv.id,
        fullName: inv.fullName,
        email: inv.email,
        phone: inv.phone,
        sharesHeld: inv.sharesHeld,
        sharePriceKsh: inv.sharePriceKsh,
        amountInvestedKsh: inv.amountInvestedKsh,
        joinedDate: inv.joinedDate,
        isSample: inv.isSample,
      },
      summary: {
        pendingPayoutKsh: round2(pendingPayoutKsh),
        totalProfitAllocatedKsh: round2(totalProfitAllocatedKsh),
        totalPaidKsh: round2(totalPaidKsh),
        activeLossCarryforwardKsh: latestClosed ? latestClosed.closingLossCarryforwardKsh : 0,
      },
      latestClosedMonth: latestClosed,
      closedMonths: closedRows.map(toMonthDTO),
      payouts: payoutRows.map((r) => toPayoutDTO(r, inv.fullName, inv.phone)),
      hasSampleData,
    };
  } catch (error) {
    console.error('Failed to load investor dashboard data:', error);
    if (error instanceof Error && error.message === 'Investor profile not found.') {
      throw error;
    }
    throw new Error('Unable to load your dashboard right now.', { cause: error });
  }
}

export async function getAdminOverviewData(): Promise<AdminOverviewDTO> {
  try {
    const [invRows, roleRows, monthRows, entryRows, payoutRows, logRows] = await Promise.all([
      db.select().from(investors).orderBy(asc(investors.fullName)),
      db.select().from(userRoles),
      db.select().from(monthlyPeriods).orderBy(desc(monthlyPeriods.monthKey)),
      db.select().from(dailyEntries).orderBy(desc(dailyEntries.entryDate), desc(dailyEntries.id)),
      db.select().from(payouts).orderBy(desc(payouts.monthKey), desc(payouts.id)),
      db.select().from(correctionLogs).orderBy(desc(correctionLogs.createdAt), desc(correctionLogs.id)),
    ]);

    const roleById = new Map(roleRows.map((r) => [r.id, r]));
    const investorById = new Map(invRows.map((i) => [i.id, i]));

    // Group daily entries by monthKey to compute live open-month totals
    const entriesByMonth = new Map<string, Array<typeof dailyEntries.$inferSelect>>();
    for (const e of entryRows) {
      const list = entriesByMonth.get(e.monthKey) ?? [];
      list.push(e);
      entriesByMonth.set(e.monthKey, list);
    }

    const latestClosedRow = monthRows.find((m) => m.status === 'closed');
    const activeLossCarryforwardKsh = latestClosedRow
      ? latestClosedRow.closingLossCarryforwardKsh
      : 0;

    // Ensure any open month reflects live entries dynamically
    const mappedMonths: MonthlyPeriodDTO[] = monthRows.map((m) => {
      if (m.status === 'closed') {
        return toMonthDTO(m);
      }
      const mEntries = entriesByMonth.get(m.monthKey) ?? [];
      const sums = sumEntriesForMonth(mEntries);
      const priorLoss = monthRows
        .filter((prev) => prev.status === 'closed' && prev.monthKey < m.monthKey)
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey))[0]?.closingLossCarryforwardKsh ?? 0;
      const dist = computeDistribution(sums.netProfit, priorLoss);
      return {
        ...toMonthDTO(m),
        totalSalesKsh: sums.sales,
        ingredientsPackagingKsh: sums.ingredients,
        rentOtherKsh: sums.rent,
        ownerSalaryKsh: sums.salary,
        netProfitKsh: sums.netProfit,
        priorLossCarryforwardKsh: priorLoss,
        distributableProfitKsh: dist.distributableProfitKsh,
        closingLossCarryforwardKsh: dist.closingLossCarryforwardKsh,
        payoutPerShareKsh: dist.payoutPerShareKsh,
      };
    });

    // If there are entries for a month that doesn't yet have a monthly_periods row, surface it too
    const existingMonthKeys = new Set(mappedMonths.map((m) => m.monthKey));
    for (const [mKey, mEntries] of entriesByMonth.entries()) {
      if (!existingMonthKeys.has(mKey)) {
        const sums = sumEntriesForMonth(mEntries);
        const priorLoss = monthRows
          .filter((prev) => prev.status === 'closed' && prev.monthKey < mKey)
          .sort((a, b) => b.monthKey.localeCompare(a.monthKey))[0]?.closingLossCarryforwardKsh ?? 0;
        const dist = computeDistribution(sums.netProfit, priorLoss);
        mappedMonths.push({
          id: 0,
          monthKey: mKey,
          status: 'open',
          totalSalesKsh: sums.sales,
          ingredientsPackagingKsh: sums.ingredients,
          rentOtherKsh: sums.rent,
          ownerSalaryKsh: sums.salary,
          netProfitKsh: sums.netProfit,
          priorLossCarryforwardKsh: priorLoss,
          distributableProfitKsh: dist.distributableProfitKsh,
          closingLossCarryforwardKsh: dist.closingLossCarryforwardKsh,
          payoutPerShareKsh: dist.payoutPerShareKsh,
          closedAt: null,
          closedBy: null,
          isSample: mEntries.some((x) => x.isSample),
        });
      }
    }
    mappedMonths.sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    // Calculate per-investor payout totals
    const payoutTotalsByInvestor = new Map<
      number,
      { allocated: number; paid: number; pending: number }
    >();
    let pendingTotalKsh = 0;
    let pendingCount = 0;
    let paidTotalKsh = 0;
    let paidCount = 0;

    for (const p of payoutRows) {
      const amt = Number(p.amountKsh);
      const curr = payoutTotalsByInvestor.get(p.investorId) ?? {
        allocated: 0,
        paid: 0,
        pending: 0,
      };
      curr.allocated += amt;
      if (p.status === 'paid') {
        curr.paid += amt;
        paidTotalKsh += amt;
        paidCount += 1;
      } else {
        curr.pending += amt;
        pendingTotalKsh += amt;
        pendingCount += 1;
      }
      payoutTotalsByInvestor.set(p.investorId, curr);
    }

    const assignedInvestorShares = invRows.reduce((sum, i) => sum + i.sharesHeld, 0);
    const totalCapitalRaisedKsh = invRows.reduce((sum, i) => sum + i.amountInvestedKsh, 0);

    const mappedInvestors: InvestorProfileDTO[] = invRows.map((i) => {
      const totals = payoutTotalsByInvestor.get(i.id) ?? {
        allocated: 0,
        paid: 0,
        pending: 0,
      };
      const roleRow = roleById.get(i.userRoleId);
      return {
        id: i.id,
        userRoleId: i.userRoleId,
        fullName: i.fullName,
        email: i.email,
        phone: i.phone,
        sharesHeld: i.sharesHeld,
        sharePriceKsh: i.sharePriceKsh,
        amountInvestedKsh: i.amountInvestedKsh,
        joinedDate: i.joinedDate,
        isActive: roleRow ? roleRow.isActive : true,
        isSample: i.isSample,
        totalAllocatedKsh: round2(totals.allocated),
        totalPaidKsh: round2(totals.paid),
        pendingPayoutKsh: round2(totals.pending),
      };
    });

    const currentOpenMonth =
      mappedMonths.find((m) => m.status === 'open') ?? null;

    const hasSampleData =
      invRows.some((i) => i.isSample) ||
      monthRows.some((m) => m.isSample) ||
      entryRows.some((e) => e.isSample) ||
      payoutRows.some((p) => p.isSample);

    return {
      capTable: {
        totalShares: BUSINESS_RULES.TOTAL_SHARES,
        ownerShares: BUSINESS_RULES.OWNER_SHARES,
        assignedInvestorShares,
        availableInvestorShares: BUSINESS_RULES.MAX_INVESTOR_SHARES - assignedInvestorShares,
        investorCount: invRows.length,
        maxInvestors: BUSINESS_RULES.MAX_INVESTORS,
        sharePriceKsh: BUSINESS_RULES.SHARE_PRICE_KSH,
        totalCapitalRaisedKsh,
      },
      payoutSummary: {
        pendingTotalKsh: round2(pendingTotalKsh),
        pendingCount,
        paidTotalKsh: round2(paidTotalKsh),
        paidCount,
      },
      currentOpenMonth,
      activeLossCarryforwardKsh,
      months: mappedMonths,
      investors: mappedInvestors,
      entries: entryRows.map(toEntryDTO),
      payouts: payoutRows.map((p) => {
        const inv = investorById.get(p.investorId);
        return toPayoutDTO(p, inv?.fullName, inv?.phone);
      }),
      correctionLogs: logRows.map(toLogDTO),
      hasSampleData,
    };
  } catch (error) {
    console.error('Failed to load admin overview:', error);
    throw new Error('Unable to load kiosk admin overview.', { cause: error });
  }
}

export async function createDailyEntry(input: {
  entryDate: string;
  category: EntryCategory;
  amountKsh: number;
  notes: string;
  recordedBy: string;
}) {
  const monthKey = input.entryDate.slice(0, 7);
  try {
    return await db.transaction(async (tx) => {
      const [existingMonth] = await tx
        .select()
        .from(monthlyPeriods)
        .where(eq(monthlyPeriods.monthKey, monthKey))
        .limit(1);

      if (existingMonth && existingMonth.status === 'closed') {
        throw new Error(
          `LOCKED:${monthKey} is already closed and locked. Use Log Correction to record adjustments.`,
        );
      }

      if (!existingMonth) {
        await tx
          .insert(monthlyPeriods)
          .values({
            monthKey,
            status: 'open',
            isSample: false,
          })
          .onConflictDoNothing();
      }

      const [created] = await tx
        .insert(dailyEntries)
        .values({
          entryDate: input.entryDate,
          monthKey,
          category: input.category,
          amountKsh: Math.round(input.amountKsh),
          notes: input.notes.trim(),
          recordedBy: input.recordedBy,
          isSample: false,
        })
        .returning();

      return toEntryDTO(created);
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('LOCKED:')) {
      throw error;
    }
    console.error('Failed to create daily entry:', error);
    throw new Error('Could not save daily entry. Please try again.', { cause: error });
  }
}

export async function deleteDailyEntry(entryId: number) {
  try {
    return await db.transaction(async (tx) => {
      const [entry] = await tx
        .select()
        .from(dailyEntries)
        .where(eq(dailyEntries.id, entryId))
        .limit(1);

      if (!entry) {
        throw new Error('NOT_FOUND:Entry not found.');
      }

      const [period] = await tx
        .select()
        .from(monthlyPeriods)
        .where(eq(monthlyPeriods.monthKey, entry.monthKey))
        .limit(1);

      if (period && period.status === 'closed') {
        throw new Error(
          `LOCKED:${entry.monthKey} is closed and locked. Past entries cannot be deleted.`,
        );
      }

      await tx.delete(dailyEntries).where(eq(dailyEntries.id, entryId));
      return { deletedId: entryId };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('LOCKED:') || error.message.startsWith('NOT_FOUND:'))
    ) {
      throw error;
    }
    console.error('Failed to delete daily entry:', error);
    throw new Error('Could not delete entry. Please try again.', { cause: error });
  }
}

export async function inviteInvestor(input: {
  fullName: string;
  email: string;
  phone: string;
  sharesHeld: number;
  joinedDate: string;
  invitedBy: string;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const shares = Math.floor(input.sharesHeld);

  try {
    return await db.transaction(async (tx) => {
      const allInvestors = await tx.select().from(investors);

      if (allInvestors.length >= BUSINESS_RULES.MAX_INVESTORS) {
        throw new Error(
          `RULE:Maximum of ${BUSINESS_RULES.MAX_INVESTORS} investors reached.`,
        );
      }

      const currentShares = allInvestors.reduce((sum, i) => sum + i.sharesHeld, 0);
      if (currentShares + shares > BUSINESS_RULES.MAX_INVESTOR_SHARES) {
        const remaining = BUSINESS_RULES.MAX_INVESTOR_SHARES - currentShares;
        throw new Error(
          `RULE:Only ${remaining} investor share${remaining === 1 ? '' : 's'} remaining out of 50.`,
        );
      }

      const [existingRole] = await tx
        .select()
        .from(userRoles)
        .where(sql`lower(${userRoles.email}) = ${normalizedEmail}`)
        .limit(1);

      if (existingRole) {
        throw new Error('RULE:An account with this email already exists.');
      }

      const [roleRow] = await tx
        .insert(userRoles)
        .values({
          email: normalizedEmail,
          role: 'investor',
          isActive: true,
          invitedBy: input.invitedBy,
        })
        .returning();

      const amountInvestedKsh = shares * BUSINESS_RULES.SHARE_PRICE_KSH;

      const [created] = await tx
        .insert(investors)
        .values({
          userRoleId: roleRow.id,
          fullName: input.fullName.trim(),
          email: normalizedEmail,
          phone: input.phone.trim(),
          sharesHeld: shares,
          sharePriceKsh: BUSINESS_RULES.SHARE_PRICE_KSH,
          amountInvestedKsh,
          joinedDate: input.joinedDate,
          isSample: false,
        })
        .returning();

      await tx.insert(correctionLogs).values({
        monthKey: input.joinedDate.slice(0, 7),
        monthlyPeriodId: null,
        actionType: 'investor_invited',
        category: 'shares',
        previousValue: `${currentShares} investor shares assigned`,
        newValue: `${currentShares + shares} investor shares assigned (+${shares} for ${created.fullName})`,
        adjustmentKsh: amountInvestedKsh,
        reason: `Invited ${created.fullName} (${normalizedEmail}) with ${shares} share(s) at KSh 1,000 each.`,
        actorEmail: input.invitedBy,
        isSample: false,
      });

      return created;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('RULE:')) {
      throw error;
    }
    console.error('Failed to invite investor:', error);
    throw new Error('Could not add investor. Please check the details and try again.', {
      cause: error,
    });
  }
}

export async function updateInvestor(input: {
  investorId: number;
  fullName: string;
  phone: string;
  sharesHeld: number;
  isActive: boolean;
  reason: string;
  actorEmail: string;
}) {
  const newShares = Math.floor(input.sharesHeld);

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(investors)
        .where(eq(investors.id, input.investorId))
        .limit(1);

      if (!existing) {
        throw new Error('NOT_FOUND:Investor not found.');
      }

      const otherInvestors = await tx
        .select()
        .from(investors)
        .where(ne(investors.id, input.investorId));

      const otherShares = otherInvestors.reduce((sum, i) => sum + i.sharesHeld, 0);
      if (otherShares + newShares > BUSINESS_RULES.MAX_INVESTOR_SHARES) {
        const maxAllowed = BUSINESS_RULES.MAX_INVESTOR_SHARES - otherShares;
        throw new Error(
          `RULE:Cannot assign ${newShares} shares. Maximum available for this investor is ${maxAllowed}.`,
        );
      }

      const amountInvestedKsh = newShares * BUSINESS_RULES.SHARE_PRICE_KSH;

      const [updated] = await tx
        .update(investors)
        .set({
          fullName: input.fullName.trim(),
          phone: input.phone.trim(),
          sharesHeld: newShares,
          amountInvestedKsh,
        })
        .where(eq(investors.id, input.investorId))
        .returning();

      await tx
        .update(userRoles)
        .set({ isActive: input.isActive })
        .where(eq(userRoles.id, existing.userRoleId));

      if (existing.sharesHeld !== newShares) {
        const now = new Date();
        const mKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        await tx.insert(correctionLogs).values({
          monthKey: mKey,
          monthlyPeriodId: null,
          actionType: 'shares_updated',
          category: 'shares',
          previousValue: `${existing.fullName}: ${existing.sharesHeld} shares`,
          newValue: `${updated.fullName}: ${newShares} shares`,
          adjustmentKsh: (newShares - existing.sharesHeld) * BUSINESS_RULES.SHARE_PRICE_KSH,
          reason: input.reason.trim() || `Updated shareholding for ${updated.fullName}`,
          actorEmail: input.actorEmail,
          isSample: false,
        });
      }

      return updated;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('RULE:') || error.message.startsWith('NOT_FOUND:'))
    ) {
      throw error;
    }
    console.error('Failed to update investor:', error);
    throw new Error('Could not update investor. Please try again.', { cause: error });
  }
}

export async function closeMonthlyPeriod(monthKey: string, closedBy: string) {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(monthlyPeriods)
        .where(eq(monthlyPeriods.monthKey, monthKey))
        .limit(1);

      if (existing && existing.status === 'closed') {
        throw new Error(`LOCKED:${monthKey} is already closed.`);
      }

      // Enforce chronological closing so carryforward math stays airtight
      const openEarlier = await tx
        .select()
        .from(monthlyPeriods)
        .where(and(eq(monthlyPeriods.status, 'open'), sql`${monthlyPeriods.monthKey} < ${monthKey}`))
        .orderBy(asc(monthlyPeriods.monthKey))
        .limit(1);

      if (openEarlier.length > 0) {
        throw new Error(
          `RULE:Please close ${openEarlier[0].monthKey} before closing ${monthKey} so loss carryforwards stay in order.`,
        );
      }

      const monthEntries = await tx
        .select()
        .from(dailyEntries)
        .where(eq(dailyEntries.monthKey, monthKey));

      const sums = sumEntriesForMonth(monthEntries);
      const priorLoss = await getLatestClosedLossCarryforward(tx, monthKey);
      const dist = computeDistribution(sums.netProfit, priorLoss);

      let periodRow: typeof monthlyPeriods.$inferSelect;
      if (existing) {
        const [updated] = await tx
          .update(monthlyPeriods)
          .set({
            status: 'closed',
            totalSalesKsh: sums.sales,
            ingredientsPackagingKsh: sums.ingredients,
            rentOtherKsh: sums.rent,
            ownerSalaryKsh: sums.salary,
            netProfitKsh: sums.netProfit,
            priorLossCarryforwardKsh: priorLoss,
            distributableProfitKsh: dist.distributableProfitKsh,
            closingLossCarryforwardKsh: dist.closingLossCarryforwardKsh,
            payoutPerShareKsh: dist.payoutPerShareKsh.toFixed(2),
            closedAt: new Date(),
            closedBy,
          })
          .where(eq(monthlyPeriods.id, existing.id))
          .returning();
        periodRow = updated;
      } else {
        const [inserted] = await tx
          .insert(monthlyPeriods)
          .values({
            monthKey,
            status: 'closed',
            totalSalesKsh: sums.sales,
            ingredientsPackagingKsh: sums.ingredients,
            rentOtherKsh: sums.rent,
            ownerSalaryKsh: sums.salary,
            netProfitKsh: sums.netProfit,
            priorLossCarryforwardKsh: priorLoss,
            distributableProfitKsh: dist.distributableProfitKsh,
            closingLossCarryforwardKsh: dist.closingLossCarryforwardKsh,
            payoutPerShareKsh: dist.payoutPerShareKsh.toFixed(2),
            closedAt: new Date(),
            closedBy,
            isSample: false,
          })
          .returning();
        periodRow = inserted;
      }

      // Generate pending payouts ONLY if distributable profit > 0
      const activeInvestors = await tx
        .select({
          id: investors.id,
          sharesHeld: investors.sharesHeld,
          isActive: userRoles.isActive,
        })
        .from(investors)
        .innerJoin(userRoles, eq(investors.userRoleId, userRoles.id));

      let payoutsCreated = 0;
      if (dist.distributableProfitKsh > 0 && dist.payoutPerShareKsh > 0) {
        for (const inv of activeInvestors) {
          if (inv.sharesHeld <= 0) continue;
          const amount = round2(inv.sharesHeld * dist.payoutPerShareKsh);
          await tx
            .insert(payouts)
            .values({
              monthlyPeriodId: periodRow.id,
              monthKey,
              investorId: inv.id,
              sharesSnapshot: inv.sharesHeld,
              payoutPerShareKsh: dist.payoutPerShareKsh.toFixed(2),
              amountKsh: amount.toFixed(2),
              status: 'pending',
              isSample: false,
            })
            .onConflictDoNothing();
          payoutsCreated += 1;
        }
      }

      await tx.insert(correctionLogs).values({
        monthKey,
        monthlyPeriodId: periodRow.id,
        actionType: 'month_closed',
        category: 'close',
        previousValue: 'open',
        newValue:
          dist.distributableProfitKsh > 0
            ? `closed · KSh ${dist.payoutPerShareKsh.toFixed(2)}/share (${payoutsCreated} payouts created)`
            : `closed · Loss carryforward KSh ${dist.closingLossCarryforwardKsh.toLocaleString('en-KE')}`,
        adjustmentKsh: sums.netProfit,
        reason: `Month ${monthKey} closed and locked. Net profit: KSh ${sums.netProfit.toLocaleString('en-KE')}.`,
        actorEmail: closedBy,
        isSample: false,
      });

      return { period: toMonthDTO(periodRow), payoutsCreated };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('LOCKED:') || error.message.startsWith('RULE:'))
    ) {
      throw error;
    }
    console.error('Failed to close monthly period:', error);
    throw new Error('Could not close this month. Please try again.', { cause: error });
  }
}

export async function logClosedMonthCorrection(input: {
  monthKey: string;
  category: EntryCategory;
  adjustmentKsh: number; // positive adds to category; negative reduces category
  reason: string;
  actorEmail: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [closedPeriod] = await tx
        .select()
        .from(monthlyPeriods)
        .where(eq(monthlyPeriods.monthKey, input.monthKey))
        .limit(1);

      if (!closedPeriod || closedPeriod.status !== 'closed') {
        throw new Error('RULE:Only closed months use the correction log.');
      }

      // Compute which value changed in the reference statement
      let prevVal = 0;
      if (input.category === 'sales') prevVal = closedPeriod.totalSalesKsh;
      else if (input.category === 'ingredients_packaging') prevVal = closedPeriod.ingredientsPackagingKsh;
      else if (input.category === 'rent_other') prevVal = closedPeriod.rentOtherKsh;
      else if (input.category === 'owner_salary') prevVal = closedPeriod.ownerSalaryKsh;

      const delta = Math.round(input.adjustmentKsh);
      const [logRow] = await tx
        .insert(correctionLogs)
        .values({
          monthKey: input.monthKey,
          monthlyPeriodId: closedPeriod.id,
          actionType: 'closed_month_correction',
          category: input.category,
          previousValue: `KSh ${prevVal.toLocaleString('en-KE')}`,
          newValue: `Adjustment ${delta >= 0 ? '+' : ''}KSh ${delta.toLocaleString('en-KE')} (carried to open month)`,
          adjustmentKsh: delta,
          reason: input.reason.trim(),
          actorEmail: input.actorEmail,
          isSample: false,
        })
        .returning();

      // Determine earliest open month after this closed month to carry the adjustment forward
      // so the closed statement & issued payouts remain immutable and auditable!
      const openMonths = await tx
        .select()
        .from(monthlyPeriods)
        .where(eq(monthlyPeriods.status, 'open'))
        .orderBy(asc(monthlyPeriods.monthKey));

      const targetOpenMonthKey =
        openMonths[0]?.monthKey ?? getNextMonthKey(input.monthKey);

      if (!openMonths[0]) {
        await tx
          .insert(monthlyPeriods)
          .values({
            monthKey: targetOpenMonthKey,
            status: 'open',
            isSample: false,
          })
          .onConflictDoNothing();
      }

      // Map signed adjustment to a non-negative ledger entry (e.g. a reduction in sales is logged as rent_other offset if negative,
      // while positive stays in its exact category, keeping CHECK amount_ksh >= 0 intact).
      let targetCategory: EntryCategory = input.category;
      let targetAmount = Math.abs(delta);
      let prefix = `Correction from ${input.monthKey} (${input.category.replace('_', ' ')}): `;
      if (delta < 0) {
        if (input.category === 'sales') {
          targetCategory = 'rent_other';
          prefix = `Sales reversal correction from ${input.monthKey}: `;
        } else {
          // Reducing a cost increases net profit -> record as sales recovery credit note
          targetCategory = 'sales';
          prefix = `Cost reduction credit from ${input.monthKey} (${input.category.replace('_', ' ')}): `;
        }
      }

      await tx.insert(dailyEntries).values({
        entryDate: `${targetOpenMonthKey}-01`,
        monthKey: targetOpenMonthKey,
        category: targetCategory,
        amountKsh: targetAmount,
        notes: `${prefix}${input.reason.trim()}`,
        recordedBy: input.actorEmail,
        isSample: false,
      });

      return { log: toLogDTO(logRow), appliedToMonthKey: targetOpenMonthKey };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('RULE:')) {
      throw error;
    }
    console.error('Failed to log correction:', error);
    throw new Error('Could not log correction. Please try again.', { cause: error });
  }
}

export async function markPayoutPaid(input: {
  payoutId: number;
  paidDate: string;
  mpesaReference: string;
  markedPaidBy: string;
}) {
  const cleanRef = input.mpesaReference.trim().toUpperCase();
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(payouts)
        .where(eq(payouts.id, input.payoutId))
        .limit(1);

      if (!existing) {
        throw new Error('NOT_FOUND:Payout record not found.');
      }

      if (existing.status === 'paid') {
        throw new Error('RULE:This payout is already marked as paid.');
      }

      const [updated] = await tx
        .update(payouts)
        .set({
          status: 'paid',
          paidDate: input.paidDate,
          mpesaReference: cleanRef,
          markedPaidBy: input.markedPaidBy,
        })
        .where(eq(payouts.id, input.payoutId))
        .returning();

      const [inv] = await tx
        .select({ fullName: investors.fullName })
        .from(investors)
        .where(eq(investors.id, existing.investorId))
        .limit(1);

      await tx.insert(correctionLogs).values({
        monthKey: existing.monthKey,
        monthlyPeriodId: existing.monthlyPeriodId,
        actionType: 'payout_marked_paid',
        category: 'payout',
        previousValue: 'pending',
        newValue: `paid · ${input.paidDate} · M-Pesa ${cleanRef}`,
        adjustmentKsh: Math.round(Number(existing.amountKsh)),
        reason: `Marked payout of KSh ${Number(existing.amountKsh).toLocaleString('en-KE')} to ${inv?.fullName ?? 'Investor'} as paid via M-Pesa (${cleanRef}).`,
        actorEmail: input.markedPaidBy,
        isSample: false,
      });

      return toPayoutDTO(updated, inv?.fullName);
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('RULE:') || error.message.startsWith('NOT_FOUND:'))
    ) {
      throw error;
    }
    console.error('Failed to mark payout paid:', error);
    throw new Error('Could not mark payout as paid. Please try again.', { cause: error });
  }
}

export async function clearSampleData(actorEmail: string) {
  try {
    return await db.transaction(async (tx) => {
      await tx.delete(payouts).where(eq(payouts.isSample, true));
      await tx.delete(dailyEntries).where(eq(dailyEntries.isSample, true));
      await tx.delete(correctionLogs).where(eq(correctionLogs.isSample, true));
      await tx.delete(monthlyPeriods).where(eq(monthlyPeriods.isSample, true));

      const sampleInvestors = await tx
        .select({ id: investors.id, userRoleId: investors.userRoleId })
        .from(investors)
        .where(eq(investors.isSample, true));

      if (sampleInvestors.length > 0) {
        await tx.delete(investors).where(eq(investors.isSample, true));
        for (const si of sampleInvestors) {
          await tx
            .delete(userRoles)
            .where(and(eq(userRoles.id, si.userRoleId), eq(userRoles.role, 'investor')));
        }
      }

      const now = new Date();
      const mKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      await tx.insert(correctionLogs).values({
        monthKey: mKey,
        monthlyPeriodId: null,
        actionType: 'closed_month_correction',
        category: 'setup',
        previousValue: 'Sample data present',
        newValue: 'Sample data removed',
        adjustmentKsh: 0,
        reason: 'Owner cleared clearly labelled sample records to begin live bookkeeping.',
        actorEmail,
        isSample: false,
      });

      return { cleared: true };
    });
  } catch (error) {
    console.error('Failed to clear sample data:', error);
    throw new Error('Could not clear sample records right now.', { cause: error });
  }
}
