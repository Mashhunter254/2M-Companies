export type UserRole = 'admin' | 'investor';

export type EntryCategory =
  | 'sales'
  | 'ingredients_packaging'
  | 'rent_other'
  | 'owner_salary';

export type MonthStatus = 'open' | 'closed';

export type PayoutStatus = 'pending' | 'paid';

export const BUSINESS_RULES = {
  TOTAL_SHARES: 100,
  OWNER_SHARES: 50,
  MAX_INVESTOR_SHARES: 50,
  MAX_INVESTORS: 49,
  SHARE_PRICE_KSH: 1000,
} as const;

export const INVESTOR_NOTICE =
  'Payouts depend on actual profit and are not guaranteed. You may lose some or all of your investment.';

export const CATEGORY_LABELS: Record<EntryCategory, string> = {
  sales: 'Sales',
  ingredients_packaging: 'Ingredients & Packaging',
  rent_other: 'Rent & Other Costs',
  owner_salary: "Owner's Salary",
};

export interface AuthSessionUser {
  id: number;
  email: string;
  role: UserRole;
  isActive: boolean;
  investorId: number | null;
  fullName: string;
}

export interface MonthlyPeriodDTO {
  id: number;
  monthKey: string;
  status: MonthStatus;
  totalSalesKsh: number;
  ingredientsPackagingKsh: number;
  rentOtherKsh: number;
  ownerSalaryKsh: number;
  netProfitKsh: number;
  priorLossCarryforwardKsh: number;
  distributableProfitKsh: number;
  closingLossCarryforwardKsh: number;
  payoutPerShareKsh: number;
  closedAt: string | null;
  closedBy: string | null;
  isSample: boolean;
}

export interface InvestorProfileDTO {
  id: number;
  userRoleId: number;
  fullName: string;
  email: string;
  phone: string;
  sharesHeld: number;
  sharePriceKsh: number;
  amountInvestedKsh: number;
  joinedDate: string;
  isActive: boolean;
  isSample: boolean;
  totalAllocatedKsh: number;
  totalPaidKsh: number;
  pendingPayoutKsh: number;
}

export interface PayoutDTO {
  id: number;
  monthlyPeriodId: number;
  monthKey: string;
  investorId: number;
  investorName?: string;
  investorPhone?: string;
  sharesSnapshot: number;
  payoutPerShareKsh: number;
  amountKsh: number;
  status: PayoutStatus;
  paidDate: string | null;
  mpesaReference: string | null;
  markedPaidBy: string | null;
  isSample: boolean;
  createdAt: string;
}

export interface InvestorDashboardDTO {
  isPreview: boolean;
  investor: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
    sharesHeld: number;
    sharePriceKsh: number;
    amountInvestedKsh: number;
    joinedDate: string;
    isSample: boolean;
  };
  summary: {
    pendingPayoutKsh: number;
    totalProfitAllocatedKsh: number;
    totalPaidKsh: number;
    activeLossCarryforwardKsh: number;
  };
  latestClosedMonth: MonthlyPeriodDTO | null;
  closedMonths: MonthlyPeriodDTO[];
  payouts: PayoutDTO[];
  hasSampleData: boolean;
}

export interface DailyEntryDTO {
  id: number;
  entryDate: string;
  monthKey: string;
  category: EntryCategory;
  amountKsh: number;
  notes: string;
  recordedBy: string;
  isSample: boolean;
  createdAt: string;
}

export interface CorrectionLogDTO {
  id: number;
  monthKey: string;
  monthlyPeriodId: number | null;
  actionType: string;
  category: string;
  previousValue: string;
  newValue: string;
  adjustmentKsh: number;
  reason: string;
  actorEmail: string;
  isSample: boolean;
  createdAt: string;
}

export interface AdminOverviewDTO {
  capTable: {
    totalShares: number;
    ownerShares: number;
    assignedInvestorShares: number;
    availableInvestorShares: number;
    investorCount: number;
    maxInvestors: number;
    sharePriceKsh: number;
    totalCapitalRaisedKsh: number;
  };
  payoutSummary: {
    pendingTotalKsh: number;
    pendingCount: number;
    paidTotalKsh: number;
    paidCount: number;
  };
  currentOpenMonth: MonthlyPeriodDTO | null;
  activeLossCarryforwardKsh: number;
  months: MonthlyPeriodDTO[];
  investors: InvestorProfileDTO[];
  entries: DailyEntryDTO[];
  payouts: PayoutDTO[];
  correctionLogs: CorrectionLogDTO[];
  hasSampleData: boolean;
}
