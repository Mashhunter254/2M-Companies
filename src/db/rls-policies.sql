-- 2M Bites Investor Dashboard — PostgreSQL Row Level Security (RLS) Reference Policies
-- Compatible with PostgreSQL / Cloud SQL (via SET LOCAL app.user_email / app.user_role)
-- and Supabase (adapt current_setting calls to auth.uid() / auth.jwt()).

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_logs ENABLE ROW LEVEL SECURITY;

-- Helper predicates based on trusted server-verified session variables
-- user_roles: Admins can manage roles; investors can ONLY read their own role record. Never self-update.
CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR lower(email) = lower(current_setting('app.user_email', true))
  );

CREATE POLICY user_roles_admin_write ON public.user_roles
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

-- investors: Admin reads/writes all; investor reads ONLY their own row.
CREATE POLICY investors_select_own_or_admin ON public.investors
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR lower(email) = lower(current_setting('app.user_email', true))
  );

CREATE POLICY investors_admin_write ON public.investors
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

-- daily_entries: Strictly admin-only.
CREATE POLICY daily_entries_admin_only ON public.daily_entries
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

-- monthly_periods: Investors can read ONLY closed months; admin reads/writes all.
CREATE POLICY monthly_periods_select_closed_or_admin ON public.monthly_periods
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR status = 'closed'
  );

CREATE POLICY monthly_periods_admin_write ON public.monthly_periods
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

-- payouts: Investors can read ONLY their own payouts; admin reads/writes all.
CREATE POLICY payouts_select_own_or_admin ON public.payouts
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR investor_id IN (
      SELECT id FROM public.investors
      WHERE lower(email) = lower(current_setting('app.user_email', true))
    )
  );

CREATE POLICY payouts_admin_write ON public.payouts
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

-- correction_logs: Append-only audit log, admin read & insert only.
CREATE POLICY correction_logs_admin_select ON public.correction_logs
  FOR SELECT USING (current_setting('app.user_role', true) = 'admin');

CREATE POLICY correction_logs_admin_insert ON public.correction_logs
  FOR INSERT WITH CHECK (current_setting('app.user_role', true) = 'admin');
