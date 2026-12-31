import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { investors, userRoles } from '../db/schema.ts';
import type { AuthSessionUser, UserRole } from '../lib/types.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  sessionUser?: AuthSessionUser;
}

export const requireFirebaseToken = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  try {
    req.firebaseUser = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }
};

// Strictly checks the separate `user_roles` table. No public sign-up is permitted.
export const requireInvitedRole = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const firebaseUser = req.firebaseUser;
  if (!firebaseUser || !firebaseUser.email) {
    res.status(401).json({ error: 'Signed-in account must include an email address.' });
    return;
  }

  const normalizedEmail = firebaseUser.email.trim().toLowerCase();

  try {
    const [roleRow] = await db
      .select()
      .from(userRoles)
      .where(sql`lower(${userRoles.email}) = ${normalizedEmail}`)
      .limit(1);

    if (!roleRow || !roleRow.isActive) {
      res.status(403).json({
        error:
          'This email has not been invited to 2M Bites. Ask the kiosk owner to add your account.',
        code: 'NOT_INVITED',
      });
      return;
    }

    // Bind Firebase UID on first login; reject mismatched UID on subsequent logins.
    if (!roleRow.firebaseUid) {
      await db
        .update(userRoles)
        .set({ firebaseUid: firebaseUser.uid })
        .where(eq(userRoles.id, roleRow.id));
    } else if (roleRow.firebaseUid !== firebaseUser.uid) {
      res.status(403).json({
        error: 'This account is linked to a different login credential.',
        code: 'UID_MISMATCH',
      });
      return;
    }

    let investorId: number | null = null;
    let fullName = firebaseUser.name || normalizedEmail.split('@')[0] || 'Member';

    if (roleRow.role === 'investor') {
      const [inv] = await db
        .select({ id: investors.id, fullName: investors.fullName })
        .from(investors)
        .where(eq(investors.userRoleId, roleRow.id))
        .limit(1);

      if (!inv) {
        res.status(403).json({
          error: 'Investor profile is not linked yet. Contact the kiosk owner.',
          code: 'PROFILE_MISSING',
        });
        return;
      }
      investorId = inv.id;
      fullName = inv.fullName;
    } else if (roleRow.role === 'admin') {
      fullName = firebaseUser.name || 'Kiosk Owner';
    }

    req.sessionUser = {
      id: roleRow.id,
      email: roleRow.email,
      role: roleRow.role as UserRole,
      isActive: roleRow.isActive,
      investorId,
      fullName,
    };

    next();
  } catch (error) {
    console.error('Role verification failed:', error);
    res.status(500).json({ error: 'Unable to verify access right now. Please try again.' });
  }
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.sessionUser || req.sessionUser.role !== 'admin') {
    res.status(403).json({ error: 'Owner access required for this action.' });
    return;
  }
  next();
};
