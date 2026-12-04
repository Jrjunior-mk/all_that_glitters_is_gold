import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess, checkPermission } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";
import { ALLOWED_TYPES_BY_ROLE, LOGISTICS_TYPES, RequestType } from "@/lib/requests";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireModuleAccess("requests");
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  const { searchParams } = new URL(req.url);
  const status = sanitizeText(searchParams.get("status"), 20);
  const type = sanitizeText(searchParams.get("type"), 30);

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (user.role_code === "CUSTOMER") {
    clauses.push("(r.requester_user_id = ? OR (r.requester_role = 'CUSTOMER' AND r.customer_id IS NOT NULL AND r.customer_id = ?))");
    params.push(user.id, user.customer_id ?? -1);
  } else if (user.role_code === "COLLECTION_AGENCY") {
    clauses.push("(r.requester_user_id = ? OR (r.requester_role = 'COLLECTION_AGENCY' AND r.agency_id IS NOT NULL AND r.agency_id = ?))");
    params.push(user.id, user.agency_id ?? -1);
  } else if (user.role_code === "RECYCLING_COMPANY") {
    const org = user.organization_id ?? -1;
    // open requests I have not declined, plus anything I accepted or declined
    clauses.push(
      `(
        (r.status = 'PENDING' AND NOT EXISTS (
           SELECT 1 FROM request_messages m WHERE m.request_id = r.id AND m.kind = 'DECLINED' AND m.sender_org_id = ?))
        OR r.responding_org_id = ?
        OR EXISTS (SELECT 1 FROM request_messages m WHERE m.request_id = r.id AND m.kind = 'DECLINED' AND m.sender_org_id = ?)
      )`
    );
    params.push(org, org, org);
  }
  // SUPER_ADMIN: everything

  if (status) {
    clauses.push("r.status = ?");
    params.push(status);
  }
  if (type) {
    clauses.push("r.request_type = ?");
    params.push(type);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const myOrg = user.organization_id ?? -1;
  const rows = toPlainRows(
    db
      .prepare(
        `SELECT r.*, pc.name AS category_name,
                (SELECT COUNT(*) FROM request_messages m
                  WHERE m.request_id = r.id AND m.kind = 'REPLY'
                    AND (? = 'SUPER_ADMIN' OR ? <> 'RECYCLING_COMPANY' OR m.sender_org_id IS NULL OR m.sender_org_id = ?)) AS reply_count,
                EXISTS (SELECT 1 FROM request_messages m
                         WHERE m.request_id = r.id AND m.kind = 'DECLINED' AND m.sender_org_id = ?) AS declined_by_me
         FROM service_requests r
         LEFT JOIN plastic_categories pc ON pc.code = r.plastic_category_code
         ${where}
         ORDER BY CASE r.status WHEN 'PENDING' THEN 0 WHEN 'ACCEPTED' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC
         LIMIT 200`
      )
      .all(user.role_code, user.role_code, myOrg, myOrg, ...params)
  );

  const counts = rows.reduce<Record<string, number>>((acc, r) => {
    const s = (r as { status: string }).status;
    acc[s] = (acc[s] ?? 0) + 1;
    return acc;
  }, {});

  const categories = toPlainRows(
    db.prepare("SELECT code, name FROM plastic_categories WHERE recyclable = 1 ORDER BY name").all()
  );

  // Pre-fill helper for the new-request form
  let defaultLocation = "";
  if (user.role_code === "CUSTOMER" && user.customer_id) {
    const c = toPlainRow<{ physical_location: string }>(
      db.prepare("SELECT physical_location FROM customers WHERE id = ?").get(user.customer_id)
    );
    defaultLocation = c?.physical_location ?? "";
  }

  return NextResponse.json({
    requests: rows,
    counts,
    categories,
    defaultLocation,
    allowedTypes: ALLOWED_TYPES_BY_ROLE[user.role_code] ?? [],
    canCreate: !!ALLOWED_TYPES_BY_ROLE[user.role_code],
    canRespond: user.role_code === "RECYCLING_COMPANY" && !!user.organization_id,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("requests");
  if (auth.error) return auth.error;
  const { user } = auth;
  const denied = checkPermission(user, "requests:create");
  if (denied) return denied;

  try {
    const body = await req.json();
    const type = sanitizeText(body.requestType, 30) as RequestType;
    const allowed = ALLOWED_TYPES_BY_ROLE[user.role_code] ?? [];
    if (!allowed.includes(type)) {
      return NextResponse.json({ error: "Your account cannot raise this type of request." }, { status: 403 });
    }

    const title = sanitizeText(body.title, 140);
    const description = sanitizeText(body.description, 1500);
    const location = sanitizeText(body.location, 200);
    const phone = sanitizeText(body.phone, 40) || user.phone || "";
    const categoryCode = sanitizeText(body.plasticCategoryCode, 40) || null;
    const preferredDate = sanitizeText(body.preferredDate, 10) || null;
    const weightRaw = body.estimatedWeightKg === "" || body.estimatedWeightKg == null ? null : Number(body.estimatedWeightKg);

    if (!title) {
      return NextResponse.json({ error: "Please give the request a short title." }, { status: 400 });
    }
    if (weightRaw !== null && (!Number.isFinite(weightRaw) || weightRaw < 0 || weightRaw > 1_000_000)) {
      return NextResponse.json({ error: "Estimated weight must be a positive number of kilograms." }, { status: 400 });
    }
    if (preferredDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) || Number.isNaN(new Date(preferredDate).getTime())) {
        return NextResponse.json({ error: "Preferred date is not a valid date." }, { status: 400 });
      }
      // "today" in Nairobi (UTC+3)
      const todayEAT = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
      if (preferredDate < todayEAT) {
        return NextResponse.json({ error: "Preferred date cannot be in the past." }, { status: 400 });
      }
    }
    if (LOGISTICS_TYPES.includes(type) || type === "PLASTIC_AVAILABILITY") {
      if (!categoryCode || !weightRaw || weightRaw <= 0) {
        return NextResponse.json({ error: "Please choose the plastic type and an estimated weight." }, { status: 400 });
      }
    }
    if (LOGISTICS_TYPES.includes(type)) {
      if (!location) {
        return NextResponse.json({ error: "A location is required for pickup and delivery requests." }, { status: 400 });
      }
      if (!preferredDate) {
        return NextResponse.json({ error: "Please choose a preferred date." }, { status: 400 });
      }
    }
    if (categoryCode) {
      const cat = categoryExists(categoryCode);
      if (!cat) {
        return NextResponse.json({ error: "Unknown plastic category." }, { status: 400 });
      }
    }

    const created = runInTransaction((db) => {
      const ref = generateRef("REQ");
      const r = db
        .prepare(
          `INSERT INTO service_requests
             (request_ref, request_type, title, description, requester_user_id, requester_role, requester_name,
              requester_phone, agency_id, customer_id, plastic_category_code, estimated_weight_kg, location,
              preferred_date, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        )
        .run(
          ref,
          type,
          title,
          description || null,
          user.id,
          user.role_code,
          user.full_name,
          phone || null,
          user.role_code === "COLLECTION_AGENCY" ? user.agency_id : null,
          user.role_code === "CUSTOMER" ? user.customer_id : null,
          categoryCode,
          weightRaw,
          location || null,
          preferredDate
        );

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "REQUEST_CREATED",
        entityType: "service_requests",
        entityId: ref,
        details: `${type}: ${title}`,
      });

      // Broadcast to every recycling company
      createNotification(db, {
        title: type === "PLASTIC_AVAILABILITY" ? "Plastic availability inquiry" : "New request awaiting your response",
        message: type === "PLASTIC_AVAILABILITY"
          ? `${user.full_name} reported plastic availability: "${title}"${weightRaw ? ` (~${weightRaw.toLocaleString("en-KE")} kg)` : ""}. Reply on the Requests page to confirm collection or availability.`
          : `${user.full_name} submitted "${title}"${weightRaw ? ` (~${weightRaw.toLocaleString("en-KE")} kg)` : ""}. Accept or decline it from the Requests page.`,
        severity: "WARNING",
        targetRole: "RECYCLING_COMPANY",
        relatedModule: "requests",
        relatedRef: ref,
      });

      return { id: Number(r.lastInsertRowid), request_ref: ref };
    });

    emitRealtimeEvent({
      type: "REQUEST_CREATED",
      message: `New request ${created.request_ref} submitted`,
      payload: { ref: created.request_ref },
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    console.error("Request POST error:", err);
    return NextResponse.json({ error: "Failed to submit request." }, { status: 500 });
  }
}

function categoryExists(code: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM plastic_categories WHERE code = ?").get(code);
}
