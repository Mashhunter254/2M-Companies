import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Separate roles table that end-users cannot modify.
// Only admin-verified backend endpoints may insert or update rows.
export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    firebaseUid: text('firebase_uid').unique(),
    role: text('role').notNull(), // 'admin' | 'investor'
    isActive: boolean('is_active').notNull().default(true),
    invitedBy: text('invited_by').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [check('user_roles_role_check', sql`${table.role} IN ('admin', 'investor')`)],
);

// Investor profiles & shareholdings.
// Business rule: total shares = 100 (50 owner, max 50 investor shares, max 49 investors, KSh 1,000/share).
export const investors = pgTable(
  'investors',
  {
    id: serial('id').primaryKey(),
    userRoleId: integer('user_role_id')
      .notNull()
      .unique()
      .references(() => userRoles.id, { onDelete: 'restrict' }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    sharesHeld: integer('shares_held').notNull(),
    sharePriceKsh: integer('share_price_ksh').notNull().default(1000),
    amountInvestedKsh: integer('amount_invested_ksh').notNull(),
    joinedDate: text('joined_date').notNull(), // YYYY-MM-DD
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check('investors_shares_range_check', sql`${table.sharesHeld} >= 1 AND ${table.sharesHeld} <= 50`),
    check('investors_share_price_check', sql`${table.sharePriceKsh} = 1000`),
    check('investors_invested_check', sql`${table.amountInvestedKsh} = ${table.sharesHeld} * ${table.sharePriceKsh}`),
  ],
);

// Daily kiosk ledger entries (admin-only).
export const dailyEntries = pgTable(
  'daily_entries',
  {
    id: serial('id').primaryKey(),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    monthKey: text('month_key').notNull(), // YYYY-MM
    category: text('category').notNull(), // 'sales' | 'ingredients_packaging' | 'rent_other' | 'owner_salary'
    amountKsh: integer('amount_ksh').notNull(),
    notes: text('notes').notNull().default(''),
    recordedBy: text('recorded_by').notNull(),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'daily_entries_category_check',
      sql`${table.category} IN ('sales', 'ingredients_packaging', 'rent_other', 'owner_salary')`,
    ),
    check('daily_entries_amount_check', sql`${table.amountKsh} >= 0`),
  ],
);

// Monthly accounting snapshots. Investors can ONLY read closed months (status = 'closed').
export const monthlyPeriods = pgTable(
  'monthly_periods',
  {
    id: serial('id').primaryKey(),
    monthKey: text('month_key').notNull().unique(), // YYYY-MM
    status: text('status').notNull().default('open'), // 'open' | 'closed'
    totalSalesKsh: integer('total_sales_ksh').notNull().default(0),
    ingredientsPackagingKsh: integer('ingredients_packaging_ksh').notNull().default(0),
    rentOtherKsh: integer('rent_other_ksh').notNull().default(0),
    ownerSalaryKsh: integer('owner_salary_ksh').notNull().default(0),
    netProfitKsh: integer('net_profit_ksh').notNull().default(0),
    priorLossCarryforwardKsh: integer('prior_loss_carryforward_ksh').notNull().default(0),
    distributableProfitKsh: integer('distributable_profit_ksh').notNull().default(0),
    closingLossCarryforwardKsh: integer('closing_loss_carryforward_ksh').notNull().default(0),
    payoutPerShareKsh: numeric('payout_per_share_ksh', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    closedAt: timestamp('closed_at'),
    closedBy: text('closed_by'),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check('monthly_periods_status_check', sql`${table.status} IN ('open', 'closed')`),
    check('monthly_periods_distributable_check', sql`${table.distributableProfitKsh} >= 0`),
    check('monthly_periods_loss_cf_check', sql`${table.closingLossCarryforwardKsh} >= 0`),
  ],
);

// Payout records generated when a month is closed. Investors read ONLY their own rows.
export const payouts = pgTable(
  'payouts',
  {
    id: serial('id').primaryKey(),
    monthlyPeriodId: integer('monthly_period_id')
      .notNull()
      .references(() => monthlyPeriods.id, { onDelete: 'restrict' }),
    monthKey: text('month_key').notNull(),
    investorId: integer('investor_id')
      .notNull()
      .references(() => investors.id, { onDelete: 'restrict' }),
    sharesSnapshot: integer('shares_snapshot').notNull(),
    payoutPerShareKsh: numeric('payout_per_share_ksh', { precision: 14, scale: 2 }).notNull(),
    amountKsh: numeric('amount_ksh', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'paid'
    paidDate: text('paid_date'), // YYYY-MM-DD
    mpesaReference: text('mpesa_reference'),
    markedPaidBy: text('marked_paid_by'),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payouts_period_investor_uidx').on(table.monthlyPeriodId, table.investorId),
    check('payouts_status_check', sql`${table.status} IN ('pending', 'paid')`),
  ],
);

// Append-only audit log for closed-month corrections and privileged actions.
export const correctionLogs = pgTable(
  'correction_logs',
  {
    id: serial('id').primaryKey(),
    monthKey: text('month_key').notNull(),
    monthlyPeriodId: integer('monthly_period_id').references(() => monthlyPeriods.id, {
      onDelete: 'set null',
    }),
    actionType: text('action_type').notNull(),
    category: text('category').notNull().default(''),
    previousValue: text('previous_value').notNull().default(''),
    newValue: text('new_value').notNull().default(''),
    adjustmentKsh: integer('adjustment_ksh').notNull().default(0),
    reason: text('reason').notNull(),
    actorEmail: text('actor_email').notNull(),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'correction_logs_action_check',
      sql`${table.actionType} IN ('closed_month_correction', 'payout_marked_paid', 'month_closed', 'investor_invited', 'shares_updated')`,
    ),
  ],
);

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  investor: one(investors, {
    fields: [userRoles.id],
    references: [investors.userRoleId],
  }),
}));

export const investorsRelations = relations(investors, ({ one, many }) => ({
  userRole: one(userRoles, {
    fields: [investors.userRoleId],
    references: [userRoles.id],
  }),
  payouts: many(payouts),
}));

export const monthlyPeriodsRelations = relations(monthlyPeriods, ({ many }) => ({
  payouts: many(payouts),
  corrections: many(correctionLogs),
}));

export const payoutsRelations = relations(payouts, ({ one }) => ({
  monthlyPeriod: one(monthlyPeriods, {
    fields: [payouts.monthlyPeriodId],
    references: [monthlyPeriods.id],
  }),
  investor: one(investors, {
    fields: [payouts.investorId],
    references: [investors.id],
  }),
}));
