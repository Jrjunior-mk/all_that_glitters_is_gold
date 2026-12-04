import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRows } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("trucks");
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  const agencyClause =
    user.role_code === "COLLECTION_AGENCY" && user.agency_id
      ? `AND t.agency_id = ${Number(user.agency_id)}`
      : "";

  const trucks = toPlainRows(
    db
      .prepare(
        `SELECT t.*,
                ca.name AS agency_name,
                d.full_name AS driver_name,
                d.national_id_or_ref AS driver_ref,
                d.phone AS driver_phone,
                COALESCE(SUM(c.net_weight_kg), 0) AS total_weight_kg,
                COUNT(c.id) AS total_trips
         FROM trucks t
         JOIN collection_agencies ca ON ca.id = t.agency_id
         LEFT JOIN drivers d ON d.id = t.driver_id
         LEFT JOIN collection_transactions c ON c.truck_id = t.id AND c.archived_at IS NULL
         WHERE t.archived_at IS NULL ${agencyClause}
         GROUP BY t.id
         ORDER BY total_weight_kg DESC`
      )
      .all()
  );

  const drivers = toPlainRows(
    db
      .prepare(
        `SELECT d.*, ca.name AS agency_name
         FROM drivers d
         JOIN collection_agencies ca ON ca.id = d.agency_id
         WHERE d.archived_at IS NULL ${
           user.role_code === "COLLECTION_AGENCY" && user.agency_id
             ? `AND d.agency_id = ${Number(user.agency_id)}`
             : ""
         }`
      )
      .all()
  );

  const agencies = toPlainRows(
    db
      .prepare(
        `SELECT id, name FROM collection_agencies WHERE archived_at IS NULL ${
          user.role_code === "COLLECTION_AGENCY" && user.agency_id
            ? `AND id = ${Number(user.agency_id)}`
            : ""
        }`
      )
      .all()
  );

  const locations = toPlainRows(db.prepare("SELECT * FROM collection_locations").all());

  return NextResponse.json({ trucks, drivers, agencies, locations });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("trucks");
  if (auth.error) return auth.error;
  const { user } = auth;

  if (!["SUPER_ADMIN", "COLLECTION_AGENCY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden: cannot manage fleet" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = sanitizeText(body.kind || "TRUCK", 20);
    const agencyId =
      user.role_code === "COLLECTION_AGENCY" && user.agency_id
        ? user.agency_id
        : Number(body.agencyId);

    if (kind === "DRIVER") {
      const fullName = sanitizeText(body.fullName, 120);
      const idRef = sanitizeText(body.nationalIdOrRef, 60);
      const license = sanitizeText(body.licenseNumber, 60);
      const phone = sanitizeText(body.phone, 40);
      if (!agencyId || !fullName || !idRef || !license) {
        return NextResponse.json({ error: "Driver name, ID/Ref, and license are required." }, { status: 400 });
      }
      const res = runInTransaction((db) => {
        const r = db
          .prepare(
            "INSERT INTO drivers (agency_id, full_name, national_id_or_ref, license_number, phone, is_sample) VALUES (?, ?, ?, ?, ?, 0)"
          )
          .run(agencyId, fullName, idRef, license, phone);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "DRIVER_CREATED",
          entityType: "drivers",
          entityId: Number(r.lastInsertRowid),
          details: `Registered driver ${fullName}`,
        });
        return { id: Number(r.lastInsertRowid) };
      });
      return NextResponse.json(res, { status: 201 });
    }

    const reg = sanitizeText(body.registrationNumber, 30).toUpperCase();
    const driverId = body.driverId ? Number(body.driverId) : null;
    const capacityKg = Number(body.capacityKg || 3500);
    const gpsDeviceId = sanitizeText(body.gpsDeviceId, 60);
    const lat = body.latitude ? Number(body.latitude) : -1.2921;
    const lng = body.longitude ? Number(body.longitude) : 36.8219;

    if (!agencyId || !reg) {
      return NextResponse.json({ error: "Agency and vehicle registration number are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const r = db
        .prepare(
          `INSERT INTO trucks (agency_id, registration_number, driver_id, capacity_kg, operational_status, latitude, longitude, gps_device_id, is_sample)
           VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, 0)`
        )
        .run(agencyId, reg, driverId, capacityKg, lat, lng, gpsDeviceId || null);
      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "TRUCK_REGISTERED",
        entityType: "trucks",
        entityId: reg,
        details: `Registered truck ${reg} (${capacityKg} kg capacity)`,
      });
      return { id: Number(r.lastInsertRowid), registration_number: reg };
    });

    emitRealtimeEvent({ type: "COLLECTION_CREATED", message: `Truck ${reg} registered` });
    return NextResponse.json({ truck: created }, { status: 201 });
  } catch (err) {
    console.error("Truck POST error:", err);
    return NextResponse.json({ error: "Failed to save truck or driver (check duplicate plate)." }, { status: 400 });
  }
}
