import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireModuleAccess("waste-collection");
  if (auth.error) return auth.error;
  const { user } = auth;

  const { searchParams } = new URL(req.url);
  const search = sanitizeText(searchParams.get("search"), 100).toLowerCase();
  const status = sanitizeText(searchParams.get("status"), 40);
  const category = sanitizeText(searchParams.get("category"), 40);
  const agencyId = searchParams.get("agencyId");
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(100, Math.max(5, Number(searchParams.get("pageSize") || 15)));
  const sortBy = searchParams.get("sortBy") === "net_weight_kg" ? "c.net_weight_kg" : "c.collection_datetime";
  const sortDir = searchParams.get("sortDir") === "asc" ? "ASC" : "DESC";

  const db = getDb();
  const clauses = ["c.archived_at IS NULL"];
  const params: (string | number)[] = [];

  if (user.role_code === "COLLECTION_AGENCY" && user.agency_id) {
    clauses.push("c.agency_id = ?");
    params.push(user.agency_id);
  } else if (agencyId) {
    clauses.push("c.agency_id = ?");
    params.push(Number(agencyId));
  }

  if (status) {
    clauses.push("c.status = ?");
    params.push(status);
  }
  if (category) {
    clauses.push("c.plastic_category_code = ?");
    params.push(category);
  }
  if (search) {
    clauses.push(
      "(LOWER(c.transaction_ref) LIKE ? OR LOWER(c.driver_name) LIKE ? OR LOWER(c.location_name) LIKE ? OR LOWER(c.supplier_name) LIKE ? OR LOWER(t.registration_number) LIKE ?)"
    );
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat, pat);
  }

  const whereSql = clauses.join(" AND ");

  const countRow = toPlainRow<{ total: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM collection_transactions c
         LEFT JOIN trucks t ON t.id = c.truck_id
         WHERE ${whereSql}`
      )
      .get(...params)
  )!;

  const offset = (page - 1) * pageSize;
  const rows = toPlainRows(
    db
      .prepare(
        `SELECT c.*, ca.name AS agency_name, t.registration_number AS truck_reg, pc.name AS category_name, pc.recyclable
         FROM collection_transactions c
         JOIN collection_agencies ca ON ca.id = c.agency_id
         JOIN trucks t ON t.id = c.truck_id
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE ${whereSql}
         ORDER BY ${sortBy} ${sortDir}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
  );

  // Reference lists for the creation form
  const agencies = toPlainRows(
    db
      .prepare(
        `SELECT id, name FROM collection_agencies WHERE archived_at IS NULL ${
          user.role_code === "COLLECTION_AGENCY" && user.agency_id ? `AND id = ${user.agency_id}` : ""
        }`
      )
      .all()
  );
  const trucks = toPlainRows(
    db
      .prepare(
        `SELECT t.id, t.registration_number, t.agency_id, t.driver_id, d.full_name AS driver_name, d.national_id_or_ref AS driver_ref
         FROM trucks t LEFT JOIN drivers d ON d.id = t.driver_id
         WHERE t.archived_at IS NULL ${
           user.role_code === "COLLECTION_AGENCY" && user.agency_id ? `AND t.agency_id = ${user.agency_id}` : ""
         }`
      )
      .all()
  );
  const locations = toPlainRows(db.prepare("SELECT id, name, county FROM collection_locations").all());
  const suppliers = toPlainRows(db.prepare("SELECT id, name, supplier_type FROM suppliers WHERE archived_at IS NULL").all());
  const categories = toPlainRows(db.prepare("SELECT code, name, recyclable FROM plastic_categories").all());

  return NextResponse.json({
    records: rows,
    total: countRow.total,
    page,
    pageSize,
    lookups: { agencies, trucks, locations, suppliers, categories },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("waste-collection");
  if (auth.error) return auth.error;
  const { user } = auth;

  if (!["SUPER_ADMIN", "COLLECTION_AGENCY", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden: cannot register collections" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const agencyId =
      user.role_code === "COLLECTION_AGENCY" && user.agency_id
        ? user.agency_id
        : Number(body.agencyId);
    const truckId = Number(body.truckId);
    const driverName = sanitizeText(body.driverName, 120);
    const driverRef = sanitizeText(body.driverRef, 60);
    const locationId = body.locationId ? Number(body.locationId) : null;
    const locationName = sanitizeText(body.locationName, 140);
    const supplierId = body.supplierId ? Number(body.supplierId) : null;
    const supplierName = sanitizeText(body.supplierName, 140);
    const plasticCategoryCode = sanitizeText(body.plasticCategoryCode, 40);
    const grossWeightKg = Number(body.grossWeightKg);
    const tareWeightKg = Number(body.tareWeightKg);
    const unit = sanitizeText(body.unit || "kg", 16);
    const notes = sanitizeText(body.notes, 400);
    const attachmentUrl = sanitizeText(body.attachmentUrl, 300);
    const receivingOfficer = sanitizeText(body.receivingOfficer || user.full_name, 120);
    const collectionDatetime = body.collectionDatetime
      ? new Date(body.collectionDatetime).toISOString()
      : new Date().toISOString();

    if (!agencyId || !truckId || !driverName || !locationName || !supplierName || !plasticCategoryCode) {
      return NextResponse.json({ error: "All required collection fields must be provided." }, { status: 400 });
    }
    if (Number.isNaN(grossWeightKg) || Number.isNaN(tareWeightKg) || grossWeightKg <= 0 || tareWeightKg < 0) {
      return NextResponse.json({ error: "Gross and tare weights must be valid positive numbers." }, { status: 400 });
    }
    if (grossWeightKg <= tareWeightKg) {
      return NextResponse.json({ error: "Gross weight must be greater than tare weight." }, { status: 400 });
    }

    const netWeightKg = Number((grossWeightKg - tareWeightKg).toFixed(2));
    const txRef = generateRef("COL");

    const created = runInTransaction((db) => {
      const truck = toPlainRow<{ id: number; agency_id: number; registration_number: string; driver_id: number | null }>(
        db.prepare("SELECT id, agency_id, registration_number, driver_id FROM trucks WHERE id = ? AND archived_at IS NULL").get(truckId)
      );
      if (!truck) throw new Error("TRUCK_NOT_FOUND");
      if (user.role_code === "COLLECTION_AGENCY" && user.agency_id && truck.agency_id !== user.agency_id) {
        throw new Error("FORBIDDEN_TRUCK");
      }

      const res = db
        .prepare(
          `INSERT INTO collection_transactions
           (transaction_ref, collection_datetime, agency_id, truck_id, driver_id, driver_name, driver_ref,
            location_id, location_name, supplier_id, supplier_name, plastic_category_code,
            gross_weight_kg, tare_weight_kg, net_weight_kg, unit, notes, attachment_url, receiving_officer,
            status, is_sample, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', 0, ?)`
        )
        .run(
          txRef,
          collectionDatetime,
          agencyId,
          truckId,
          truck.driver_id,
          driverName,
          driverRef || "N/A",
          locationId,
          locationName,
          supplierId,
          supplierName,
          plasticCategoryCode,
          grossWeightKg,
          tareWeightKg,
          netWeightKg,
          unit,
          notes,
          attachmentUrl || null,
          receivingOfficer,
          user.id
        );

      db.prepare("UPDATE trucks SET last_collection_at = ? WHERE id = ?").run(collectionDatetime, truckId);

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "COLLECTION_REGISTERED",
        entityType: "collection_transactions",
        entityId: txRef,
        details: `Truck ${truck.registration_number} delivered ${netWeightKg} kg of ${plasticCategoryCode}`,
      });

      createNotification(db, {
        title: "New Waste Delivery Registered",
        message: `Truck ${truck.registration_number} logged ${netWeightKg} kg of ${plasticCategoryCode} (${txRef}). Awaiting delivery verification.`,
        severity: "WARNING",
        targetRole: "RECYCLING_COMPANY",
        relatedModule: "waste-collection",
        relatedRef: txRef,
      });

      return { id: Number(res.lastInsertRowid), transaction_ref: txRef, net_weight_kg: netWeightKg };
    });

    emitRealtimeEvent({
      type: "COLLECTION_CREATED",
      message: `New collection ${created.transaction_ref} (${created.net_weight_kg} kg) registered`,
      payload: created,
    });

    return NextResponse.json({ collection: created }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "TRUCK_NOT_FOUND") {
      return NextResponse.json({ error: "Selected truck not found." }, { status: 404 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN_TRUCK") {
      return NextResponse.json({ error: "Forbidden: truck does not belong to your agency." }, { status: 403 });
    }
    console.error("Create collection error:", err);
    return NextResponse.json({ error: "Failed to register collection." }, { status: 500 });
  }
}
