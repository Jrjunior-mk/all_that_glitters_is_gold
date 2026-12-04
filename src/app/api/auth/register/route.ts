import { NextRequest, NextResponse } from "next/server";
import { runInTransaction, logAudit, createNotification, toPlainRow } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { hashPassword, signSessionToken, sanitizeText } from "@/lib/crypto";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";

const SELF_REGISTER_ROLES = new Set(["CUSTOMER", "VOLUNTEER", "COLLECTION_AGENCY", "ENVIRONMENTAL_ORG"]);

export async function POST(req: NextRequest) {
  try {
    ensureSeeded();
    const body = await req.json();
    const email = sanitizeText(body.email, 180).toLowerCase();
    const password = String(body.password ?? "");
    const fullName = sanitizeText(body.fullName, 120);
    const phone = sanitizeText(body.phone, 40) || "+254 700 000 000";
    const roleCode = sanitizeText(body.roleCode || "CUSTOMER", 40);
    const organizationName = sanitizeText(body.organizationName, 140);
    const location = sanitizeText(body.location || "Nairobi", 140);
    const customerCategory = sanitizeText(body.customerCategory || "Homes", 60);

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: "Full name, email, and password are required." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }
    if (!SELF_REGISTER_ROLES.has(roleCode)) {
      return NextResponse.json(
        { error: "Self-registration is allowed only for Customer, Volunteer, Collection Agency, or Environmental Organization roles." },
        { status: 403 }
      );
    }

    const result = runInTransaction((db) => {
      const existing = toPlainRow(
        db.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(email)
      );
      if (existing) {
        throw new Error("EMAIL_EXISTS");
      }

      let organizationId: number | null = null;
      let agencyId: number | null = null;
      let customerId: number | null = null;
      let volunteerId: number | null = null;

      if (roleCode === "CUSTOMER") {
        const custCode = `CUST-${Date.now().toString().slice(-5)}`;
        const res = db
          .prepare(
            `INSERT INTO customers (customer_code, name, contact_person, phone, email, physical_location, category, is_sample)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
          )
          .run(custCode, organizationName || fullName, fullName, phone, email, location, customerCategory);
        customerId = Number(res.lastInsertRowid);
      } else if (roleCode === "VOLUNTEER") {
        const res = db
          .prepare(
            `INSERT INTO volunteers (full_name, phone, email, county, skills_or_interest, is_sample)
             VALUES (?, ?, ?, ?, ?, 0)`
          )
          .run(fullName, phone, email, location, sanitizeText(body.skills || "Community clean-ups", 160));
        volunteerId = Number(res.lastInsertRowid);
      } else if (roleCode === "COLLECTION_AGENCY") {
        const orgRes = db
          .prepare(
            `INSERT INTO organizations (name, org_type, county, phone, email, is_sample)
             VALUES (?, 'COLLECTION_AGENCY', ?, ?, ?, 0)`
          )
          .run(organizationName || `${fullName} Collectors`, location, phone, email);
        organizationId = Number(orgRes.lastInsertRowid);
        const agRes = db
          .prepare(
            `INSERT INTO collection_agencies (organization_id, name, contact_person, phone, email, county, service_zone, is_sample)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
          )
          .run(organizationId, organizationName || `${fullName} Collectors`, fullName, phone, email, location, location);
        agencyId = Number(agRes.lastInsertRowid);
      } else if (roleCode === "ENVIRONMENTAL_ORG") {
        const orgRes = db
          .prepare(
            `INSERT INTO organizations (name, org_type, county, phone, email, is_sample)
             VALUES (?, 'ENVIRONMENTAL_ORG', ?, ?, ?, 0)`
          )
          .run(organizationName || `${fullName} Environmental Initiative`, location, phone, email);
        organizationId = Number(orgRes.lastInsertRowid);
      }

      const passHash = hashPassword(password);
      const userRes = db
        .prepare(
          `INSERT INTO users (email, password_hash, full_name, phone, role_code, organization_id, agency_id, customer_id, volunteer_id, status, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0)`
        )
        .run(email, passHash, fullName, phone, roleCode, organizationId, agencyId, customerId, volunteerId);
      const userId = Number(userRes.lastInsertRowid);

      logAudit(db, {
        userId,
        userEmail: email,
        userRole: roleCode,
        action: "USER_REGISTERED",
        entityType: "users",
        entityId: userId,
        details: `Self-registered as ${roleCode}`,
      });

      createNotification(db, {
        title: "New Account Registered",
        message: `${fullName} (${roleCode}) joined TWENDE GREEN.`,
        severity: "INFO",
        targetRole: "SUPER_ADMIN",
        relatedModule: "settings",
      });

      return { userId, organizationId, agencyId, customerId, volunteerId };
    });

    emitRealtimeEvent({
      type: "NOTIFICATION_CREATED",
      message: `New user ${fullName} registered as ${roleCode}`,
    });

    const token = signSessionToken({
      userId: result.userId,
      email,
      role: roleCode,
      fullName,
      organizationId: result.organizationId,
      agencyId: result.agencyId,
      customerId: result.customerId,
      volunteerId: result.volunteerId,
    });

    const response = NextResponse.json(
      {
        user: {
          id: result.userId,
          email,
          full_name: fullName,
          role_code: roleCode,
          organization_id: result.organizationId,
          agency_id: result.agencyId,
          customer_id: result.customerId,
          volunteer_id: result.volunteerId,
        },
      },
      { status: 201 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_EXISTS") {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }
    console.error("Register error:", error);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
