import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb, toPlainRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  const rows = toPlainRows(
    db
      .prepare(
        `SELECT * FROM notifications
         WHERE (target_user_id IS NULL AND (target_role = 'ALL' OR target_role = ? OR ? = 'SUPER_ADMIN'))
            OR target_user_id = ?
         ORDER BY id DESC LIMIT 60`
      )
      .all(user.role_code, user.role_code, user.id)
  );
  const unreadCount = rows.filter((r) => (r as { is_read: number }).is_read === 0).length;
  return NextResponse.json({ notifications: rows, unreadCount });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  const body = await req.json();
  if (body.markAll) {
    db.prepare(
      `UPDATE notifications SET is_read = 1
       WHERE (target_user_id IS NULL AND (target_role = 'ALL' OR target_role = ? OR ? = 'SUPER_ADMIN'))
          OR target_user_id = ?`
    ).run(user.role_code, user.role_code, user.id);
  } else if (body.id) {
    db.prepare(
      `UPDATE notifications SET is_read = 1
       WHERE id = ? AND (target_user_id IS NULL OR target_user_id = ?)`
    ).run(Number(body.id), user.id);
  }
  return NextResponse.json({ ok: true });
}
