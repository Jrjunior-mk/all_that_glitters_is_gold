import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb, toPlainRow } from "./db";
import { ensureSeeded } from "./seed";
import { verifySessionToken } from "./crypto";
import { RoleCode, hasPermission, canAccessModule, ModuleId } from "./rbac";

export const SESSION_COOKIE_NAME = "twende_session";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role_code: RoleCode;
  organization_id: number | null;
  agency_id: number | null;
  customer_id: number | null;
  volunteer_id: number | null;
  status: string;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  ensureSeeded();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const db = getDb();
  const row = toPlainRow<AuthUser>(
    db
      .prepare(
        `SELECT id, email, full_name, phone, role_code, organization_id, agency_id, customer_id, volunteer_id, status
         FROM users WHERE id = ? AND archived_at IS NULL`
      )
      .get(payload.userId)
  );
  if (!row || row.status !== "ACTIVE") return null;
  return row;
}

export async function requireAuth(allowedRoles?: RoleCode[]): Promise<
  | { user: AuthUser; error: null }
  | { user: null; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role_code)) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "Forbidden: insufficient role permissions" },
        { status: 403 }
      ),
    };
  }
  return { user, error: null };
}

export async function requireModuleAccess(moduleId: ModuleId) {
  const res = await requireAuth();
  if (res.error) return res;
  if (!canAccessModule(res.user.role_code, moduleId)) {
    return {
      user: null,
      error: NextResponse.json(
        { error: `Forbidden: role ${res.user.role_code} cannot access ${moduleId}` },
        { status: 403 }
      ),
    };
  }
  return res;
}

export function checkPermission(user: AuthUser, perm: string): NextResponse | null {
  if (!hasPermission(user.role_code, perm)) {
    return NextResponse.json(
      { error: `Forbidden: missing permission ${perm}` },
      { status: 403 }
    );
  }
  return null;
}
