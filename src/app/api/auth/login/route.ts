import { NextRequest, NextResponse } from "next/server";
import { getDb, logAudit, toPlainRow } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { verifyPassword, signSessionToken, sanitizeText } from "@/lib/crypto";
import { SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    ensureSeeded();
    const body = await req.json();
    const email = sanitizeText(body.email, 180).toLowerCase();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const db = getDb();
    const user = toPlainRow<{
      id: number;
      email: string;
      password_hash: string;
      full_name: string;
      role_code: string;
      organization_id: number | null;
      agency_id: number | null;
      customer_id: number | null;
      volunteer_id: number | null;
      status: string;
    }>(
      db
        .prepare(
          `SELECT id, email, password_hash, full_name, role_code, organization_id, agency_id, customer_id, volunteer_id, status
           FROM users WHERE LOWER(email) = ? AND archived_at IS NULL`
        )
        .get(email)
    );

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.json(
        { error: `Account is currently ${user.status.toLowerCase()}. Contact Super Administrator.` },
        { status: 403 }
      );
    }

    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
    logAudit(db, {
      userId: user.id,
      userEmail: user.email,
      userRole: user.role_code,
      action: "USER_LOGIN",
      entityType: "users",
      entityId: user.id,
      details: "Authenticated session created",
    });

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role_code,
      fullName: user.full_name,
      organizationId: user.organization_id,
      agencyId: user.agency_id,
      customerId: user.customer_id,
      volunteerId: user.volunteer_id,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role_code: user.role_code,
        organization_id: user.organization_id,
        agency_id: user.agency_id,
        customer_id: user.customer_id,
        volunteer_id: user.volunteer_id,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}
