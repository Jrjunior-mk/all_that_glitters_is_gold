import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRows, toPlainRow } from "@/lib/db";
import { hashPassword, sanitizeText } from "@/lib/crypto";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(["SUPER_ADMIN"]);
  if (auth.error) return auth.error;
  const db = getDb();

  const { searchParams } = new URL(req.url);
  if (searchParams.get("backup") === "json") {
    const tables = [
      "organizations",
      "collection_agencies",
      "trucks",
      "drivers",
      "collection_transactions",
      "inventory",
      "inventory_transactions",
      "recycling_batches",
      "recycled_boards",
      "products",
      "customers",
      "sales",
      "invoices",
      "payments",
      "expenses",
      "partners",
      "community_events",
      "system_settings",
    ];
    const snapshot: Record<string, unknown[]> = {};
    for (const t of tables) {
      snapshot[t] = toPlainRows(db.prepare(`SELECT * FROM ${t}`).all());
    }
    logAudit(db, {
      userId: auth.user.id,
      userEmail: auth.user.email,
      userRole: auth.user.role_code,
      action: "BACKUP_EXPORTED",
      entityType: "system",
      entityId: "snapshot",
      details: "Exported full relational JSON backup",
    });
    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), snapshot }, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="twende-green-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  }

  const users = toPlainRows(
    db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.phone, u.role_code, u.organization_id, u.agency_id, u.status, u.last_login_at, u.created_at, u.is_sample,
                o.name AS organization_name
         FROM users u
         LEFT JOIN organizations o ON o.id = u.organization_id
         WHERE u.archived_at IS NULL
         ORDER BY u.id ASC`
      )
      .all()
  );
  const roles = toPlainRows(db.prepare("SELECT * FROM roles").all());
  const organizations = toPlainRows(db.prepare("SELECT id, name, org_type FROM organizations WHERE archived_at IS NULL").all());
  const agencies = toPlainRows(db.prepare("SELECT id, name FROM collection_agencies WHERE archived_at IS NULL").all());
  const settings = toPlainRows(db.prepare("SELECT * FROM system_settings").all());
  const auditLogs = toPlainRows(db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 80").all());
  const iotLogs = toPlainRows(db.prepare("SELECT * FROM iot_telemetry_logs ORDER BY id DESC LIMIT 25").all());

  return NextResponse.json({ users, roles, organizations, agencies, settings, auditLogs, iotLogs });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["SUPER_ADMIN"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 30);

    if (action === "CREATE_USER") {
      const email = sanitizeText(body.email, 180).toLowerCase();
      const fullName = sanitizeText(body.fullName, 120);
      const phone = sanitizeText(body.phone, 40);
      const roleCode = sanitizeText(body.roleCode, 40);
      const password = String(body.password || "Twende@2026");
      const agencyId = body.agencyId ? Number(body.agencyId) : null;
      const organizationId = body.organizationId ? Number(body.organizationId) : null;

      if (!email || !fullName || !roleCode) {
        return NextResponse.json({ error: "Email, full name, and role are required." }, { status: 400 });
      }

      const created = runInTransaction((db) => {
        const exists = toPlainRow(db.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(email));
        if (exists) throw new Error("EMAIL_EXISTS");

        const r = db
          .prepare(
            `INSERT INTO users (email, password_hash, full_name, phone, role_code, organization_id, agency_id, status, is_sample)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0)`
          )
          .run(email, hashPassword(password), fullName, phone, roleCode, organizationId, agencyId);

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "ADMIN_USER_CREATED",
          entityType: "users",
          entityId: Number(r.lastInsertRowid),
          details: `Created user ${email} with role ${roleCode}`,
        });
        return { id: Number(r.lastInsertRowid) };
      });
      return NextResponse.json({ user: created }, { status: 201 });
    }

    if (action === "UPDATE_USER") {
      const targetUserId = Number(body.userId);
      const status = body.status ? sanitizeText(body.status, 20) : null;
      const roleCode = body.roleCode ? sanitizeText(body.roleCode, 40) : null;
      if (!targetUserId) return NextResponse.json({ error: "userId required" }, { status: 400 });

      runInTransaction((db) => {
        if (status) db.prepare("UPDATE users SET status = ? WHERE id = ?").run(status, targetUserId);
        if (roleCode) db.prepare("UPDATE users SET role_code = ? WHERE id = ?").run(roleCode, targetUserId);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "ADMIN_USER_UPDATED",
          entityType: "users",
          entityId: targetUserId,
          details: `Updated status=${status || "unchanged"}, role=${roleCode || "unchanged"}`,
        });
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "UPDATE_SETTING") {
      const key = sanitizeText(body.key, 80);
      const value = sanitizeText(body.value, 500);
      if (!key) return NextResponse.json({ error: "Setting key required" }, { status: 400 });

      runInTransaction((db) => {
        db.prepare(
          "INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
        ).run(key, value);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "SETTING_UPDATED",
          entityType: "system_settings",
          entityId: key,
          details: `Set ${key} = ${value}`,
        });
      });
      emitRealtimeEvent({ type: "SETTINGS_UPDATED", message: `System setting ${key} updated` });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid settings action." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.message === "EMAIL_EXISTS") {
      return NextResponse.json({ error: "User email already exists." }, { status: 409 });
    }
    console.error("Settings POST error:", err);
    return NextResponse.json({ error: "Settings action failed." }, { status: 500 });
  }
}
