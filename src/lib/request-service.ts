import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows, createNotification } from "./db";
import type { AuthUser } from "./auth";

export interface RequestRow {
  id: number;
  request_ref: string;
  request_type: string;
  title: string;
  description: string | null;
  requester_user_id: number;
  requester_role: string;
  requester_name: string;
  requester_phone: string | null;
  agency_id: number | null;
  customer_id: number | null;
  plastic_category_code: string | null;
  estimated_weight_kg: number | null;
  location: string | null;
  preferred_date: string | null;
  status: string;
  responded_by_user_id: number | null;
  responded_by_name: string | null;
  responding_org_id: number | null;
  responding_org_name: string | null;
  response_message: string | null;
  scheduled_date: string | null;
  responded_at: string | null;
  completed_at: string | null;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: number;
  request_id: number;
  sender_user_id: number | null;
  sender_name: string;
  sender_role: string;
  sender_org_id: number | null;
  message: string;
  kind: string;
  created_at: string;
}

export function getRequestById(db: DatabaseSync, id: number): RequestRow | null {
  return toPlainRow<RequestRow>(db.prepare("SELECT * FROM service_requests WHERE id = ?").get(id));
}

/** True when the user belongs to the side that raised the request (same person, agency or customer account). */
export function isRequesterSide(user: AuthUser, r: RequestRow): boolean {
  if (r.requester_user_id === user.id) return true;
  if (user.role_code !== r.requester_role) return false;
  if (r.requester_role === "COLLECTION_AGENCY") return !!user.agency_id && user.agency_id === r.agency_id;
  if (r.requester_role === "CUSTOMER") return !!user.customer_id && user.customer_id === r.customer_id;
  return false;
}

export function hasOrgDeclined(db: DatabaseSync, requestId: number, orgId: number | null): boolean {
  if (!orgId) return false;
  return !!db
    .prepare(
      "SELECT 1 FROM request_messages WHERE request_id = ? AND kind = 'DECLINED' AND sender_org_id = ? LIMIT 1"
    )
    .get(requestId, orgId);
}

/** Can this user see the request at all? Recycling companies only see open requests and their own. */
export function canViewRequest(db: DatabaseSync, user: AuthUser, r: RequestRow): boolean {
  if (user.role_code === "SUPER_ADMIN") return true;
  if (isRequesterSide(user, r)) return true;
  if (user.role_code === "RECYCLING_COMPANY") {
    if (r.responding_org_id && r.responding_org_id === user.organization_id) return true;
    if (hasOrgDeclined(db, r.id, user.organization_id)) return true;
    return r.status === "PENDING";
  }
  return false;
}

/**
 * Thread visibility: the requester sees everything. A recycling company only sees the
 * requester's messages, its own messages, and system messages, so competing recyclers
 * never see each other's quotes, questions or reasons for declining.
 */
export function getVisibleMessages(db: DatabaseSync, user: AuthUser, requestId: number): MessageRow[] {
  if (user.role_code === "RECYCLING_COMPANY") {
    return toPlainRows<MessageRow>(
      db
        .prepare(
          `SELECT * FROM request_messages
           WHERE request_id = ? AND (sender_org_id IS NULL OR sender_org_id = ?)
           ORDER BY id ASC`
        )
        .all(requestId, user.organization_id ?? -1)
    );
  }
  return toPlainRows<MessageRow>(
    db.prepare("SELECT * FROM request_messages WHERE request_id = ? ORDER BY id ASC").all(requestId)
  );
}

export function addMessage(
  db: DatabaseSync,
  p: {
    requestId: number;
    user: AuthUser;
    message: string;
    kind?: "REPLY" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "COMPLETED";
  }
) {
  const orgId = p.user.role_code === "RECYCLING_COMPANY" ? p.user.organization_id : null;
  db.prepare(
    `INSERT INTO request_messages (request_id, sender_user_id, sender_name, sender_role, sender_org_id, message, kind)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(p.requestId, p.user.id, p.user.full_name, p.user.role_code, orgId, p.message, p.kind ?? "REPLY");
  db.prepare("UPDATE service_requests SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(p.requestId);
}

/** Private notification for every active user of a recycling organization. */
export function notifyOrgUsers(
  db: DatabaseSync,
  orgId: number,
  n: { title: string; message: string; severity?: "INFO" | "SUCCESS" | "WARNING" | "ALERT"; ref: string }
) {
  const users = db
    .prepare(
      `SELECT id FROM users
       WHERE organization_id = ? AND role_code = 'RECYCLING_COMPANY' AND status = 'ACTIVE' AND archived_at IS NULL`
    )
    .all(orgId) as Array<{ id: number }>;
  for (const u of users) {
    createNotification(db, {
      title: n.title,
      message: n.message,
      severity: n.severity,
      targetUserId: u.id,
      relatedModule: "requests",
      relatedRef: n.ref,
    });
  }
}

/** Private notification for the person who raised the request, plus colleagues on the same agency/customer account. */
export function notifyRequesterSide(
  db: DatabaseSync,
  r: RequestRow,
  n: { title: string; message: string; severity?: "INFO" | "SUCCESS" | "WARNING" | "ALERT" },
  excludeUserId?: number
) {
  const ids = new Set<number>([r.requester_user_id]);
  const colleagues =
    r.requester_role === "COLLECTION_AGENCY" && r.agency_id
      ? (db
          .prepare("SELECT id FROM users WHERE agency_id = ? AND status = 'ACTIVE' AND archived_at IS NULL")
          .all(r.agency_id) as Array<{ id: number }>)
      : r.requester_role === "CUSTOMER" && r.customer_id
      ? (db
          .prepare("SELECT id FROM users WHERE customer_id = ? AND status = 'ACTIVE' AND archived_at IS NULL")
          .all(r.customer_id) as Array<{ id: number }>)
      : [];
  for (const c of colleagues) ids.add(c.id);
  if (excludeUserId) ids.delete(excludeUserId);
  for (const id of ids) {
    createNotification(db, {
      ...n,
      targetUserId: id,
      relatedModule: "requests",
      relatedRef: r.request_ref,
    });
  }
}

/** Orgs that have posted in this thread (used to route a requester's follow-up reply). */
export function orgsInThread(db: DatabaseSync, requestId: number): number[] {
  const rows = db
    .prepare("SELECT DISTINCT sender_org_id AS id FROM request_messages WHERE request_id = ? AND sender_org_id IS NOT NULL")
    .all(requestId) as Array<{ id: number }>;
  return rows.map((r) => r.id);
}

export function activeRecyclingOrgCount(db: DatabaseSync): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM organizations o
       WHERE o.org_type = 'RECYCLING_COMPANY' AND o.status = 'ACTIVE' AND o.archived_at IS NULL
         AND EXISTS (SELECT 1 FROM users u WHERE u.organization_id = o.id AND u.role_code = 'RECYCLING_COMPANY'
                     AND u.status = 'ACTIVE' AND u.archived_at IS NULL)`
    )
    .get() as { c: number };
  return row.c;
}

export function declinedOrgCount(db: DatabaseSync, requestId: number): number {
  const row = db
    .prepare(
      "SELECT COUNT(DISTINCT sender_org_id) AS c FROM request_messages WHERE request_id = ? AND kind = 'DECLINED'"
    )
    .get(requestId) as { c: number };
  return row.c;
}
