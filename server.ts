import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  requireAdmin,
  requireFirebaseToken,
  requireInvitedRole,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  clearSampleData,
  closeMonthlyPeriod,
  createDailyEntry,
  deleteDailyEntry,
  getAdminOverviewData,
  getInvestorDashboardData,
  inviteInvestor,
  logClosedMonthCorrection,
  markPayoutPaid,
  updateInvestor,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// Minimal security headers compatible with AI Studio iframe preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const monthRegex = /^\d{4}-\d{2}$/;
const mpesaRegex = /^[A-Z0-9]{6,20}$/;

const createEntrySchema = z.object({
  entryDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  category: z.enum(['sales', 'ingredients_packaging', 'rent_other', 'owner_salary']),
  amountKsh: z.number().int().min(1, 'Amount must be at least KSh 1.').max(10_000_000),
  notes: z.string().max(240).optional().default(''),
});

const inviteInvestorSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the investor name.').max(100),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  phone: z.string().trim().max(30).optional().default(''),
  sharesHeld: z.number().int().min(1, 'Minimum 1 share.').max(50, 'Maximum 50 shares.'),
  joinedDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
});

const updateInvestorSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().default(''),
  sharesHeld: z.number().int().min(1).max(50),
  isActive: z.boolean(),
  reason: z.string().trim().max(240).optional().default(''),
});

const correctionSchema = z.object({
  category: z.enum(['sales', 'ingredients_packaging', 'rent_other', 'owner_salary']),
  adjustmentKsh: z
    .number()
    .int()
    .refine((v) => v !== 0, 'Adjustment cannot be zero.')
    .refine((v) => Math.abs(v) <= 10_000_000, 'Adjustment exceeds limit.'),
  reason: z
    .string()
    .trim()
    .min(5, 'Please provide a brief reason for the correction log.')
    .max(300),
});

const markPaidSchema = z.object({
  paidDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  mpesaReference: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .refine((s) => mpesaRegex.test(s), 'M-Pesa reference must be 6–20 letters/numbers.'),
});

function handleDomainError(res: express.Response, error: unknown) {
  if (error instanceof Error) {
    if (error.message.startsWith('LOCKED:')) {
      res.status(409).json({ error: error.message.slice('LOCKED:'.length) });
      return;
    }
    if (error.message.startsWith('RULE:')) {
      res.status(400).json({ error: error.message.slice('RULE:'.length) });
      return;
    }
    if (error.message.startsWith('NOT_FOUND:')) {
      res.status(404).json({ error: error.message.slice('NOT_FOUND:'.length) });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: 'An unexpected error occurred.' });
}

// Health check (does not eagerly probe DB on startup)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Current authenticated & invited user session
app.get('/api/me', requireFirebaseToken, requireInvitedRole, (req: AuthRequest, res) => {
  res.json({ user: req.sessionUser });
});

// Investor dashboard: investor reads strictly their own data + closed months
app.get(
  '/api/investor/dashboard',
  requireFirebaseToken,
  requireInvitedRole,
  async (req: AuthRequest, res) => {
    try {
      const session = req.sessionUser!;
      if (session.role === 'investor' && session.investorId) {
        const data = await getInvestorDashboardData(session.investorId, false);
        res.json(data);
        return;
      }
      res.status(403).json({
        error: 'Use an investor preview link from the admin dashboard to view an investor screen.',
      });
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin overview
app.get(
  '/api/admin/overview',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (_req: AuthRequest, res) => {
    try {
      const data = await getAdminOverviewData();
      res.json(data);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin read-only preview of a specific investor's exact screen
app.get(
  '/api/admin/preview-investor/:id',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid investor ID.' });
      return;
    }
    try {
      const data = await getInvestorDashboardData(id, true);
      res.json(data);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: record daily entry
app.post(
  '/api/admin/entries',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const parsed = createEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid entry.' });
      return;
    }
    try {
      const entry = await createDailyEntry({
        ...parsed.data,
        recordedBy: req.sessionUser!.email,
      });
      res.status(201).json({ entry });
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: delete open-month entry
app.delete(
  '/api/admin/entries/:id',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid entry ID.' });
      return;
    }
    try {
      const result = await deleteDailyEntry(id);
      res.json(result);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: invite investor and assign shares
app.post(
  '/api/admin/investors',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const parsed = inviteInvestorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid investor details.' });
      return;
    }
    try {
      const investor = await inviteInvestor({
        ...parsed.data,
        invitedBy: req.sessionUser!.email,
      });
      res.status(201).json({ investor });
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: update investor profile / shares / active status
app.patch(
  '/api/admin/investors/:id',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid investor ID.' });
      return;
    }
    const parsed = updateInvestorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid investor update.' });
      return;
    }
    try {
      const investor = await updateInvestor({
        investorId: id,
        ...parsed.data,
        actorEmail: req.sessionUser!.email,
      });
      res.json({ investor });
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: close & lock a month and create investor payouts
app.post(
  '/api/admin/months/:monthKey/close',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const monthKey = String(req.params['monthKey'] || '');
    if (!monthRegex.test(monthKey)) {
      res.status(400).json({ error: 'Invalid month format (expected YYYY-MM).' });
      return;
    }
    try {
      const result = await closeMonthlyPeriod(monthKey, req.sessionUser!.email);
      res.json(result);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: log correction against a closed month
app.post(
  '/api/admin/months/:monthKey/correction',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const monthKey = String(req.params['monthKey'] || '');
    if (!monthRegex.test(monthKey)) {
      res.status(400).json({ error: 'Invalid month format (expected YYYY-MM).' });
      return;
    }
    const parsed = correctionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid correction.' });
      return;
    }
    try {
      const result = await logClosedMonthCorrection({
        monthKey,
        ...parsed.data,
        actorEmail: req.sessionUser!.email,
      });
      res.json(result);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: mark payout as paid with date and M-Pesa reference
app.post(
  '/api/admin/payouts/:id/mark-paid',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid payout ID.' });
      return;
    }
    const parsed = markPaidSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment details.' });
      return;
    }
    try {
      const payout = await markPayoutPaid({
        payoutId: id,
        ...parsed.data,
        markedPaidBy: req.sessionUser!.email,
      });
      res.json({ payout });
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Admin: clear sample data to start live bookkeeping
app.post(
  '/api/admin/clear-sample-data',
  requireFirebaseToken,
  requireInvitedRole,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const result = await clearSampleData(req.sessionUser!.email);
      res.json(result);
    } catch (error) {
      handleDomainError(res, error);
    }
  },
);

// Catch-all for unknown /api routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function start() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`2M Bites server listening on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start 2M Bites server:', err);
  process.exit(1);
});
