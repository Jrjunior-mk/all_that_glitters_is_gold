import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { runInTransaction, logAudit, createNotification, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireModuleAccess("waste-collection");
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await context.params;
  const recordId = Number(id);

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 40);

    const updated = runInTransaction((db) => {
      const existing = toPlainRow<{
        id: number;
        transaction_ref: string;
        agency_id: number;
        plastic_category_code: string;
        net_weight_kg: number;
        gross_weight_kg: number;
        tare_weight_kg: number;
        supplier_name: string;
        status: string;
      }>(
        db
          .prepare("SELECT * FROM collection_transactions WHERE id = ? AND archived_at IS NULL")
          .get(recordId)
      );
      if (!existing) throw new Error("NOT_FOUND");

      if (action === "VERIFY" || action === "REJECT") {
        if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
          throw new Error("FORBIDDEN_VERIFY");
        }
        if (existing.status !== "PENDING_VERIFICATION") {
          throw new Error("ALREADY_PROCESSED");
        }

        if (action === "REJECT") {
          db.prepare(
            "UPDATE collection_transactions SET status = 'REJECTED', verified_by = ?, verified_at = datetime('now'), notes = COALESCE(notes, '') || ? WHERE id = ?"
          ).run(user.id, ` [Rejected: ${sanitizeText(body.reason || "Quality failed", 150)}]`, recordId);

          logAudit(db, {
            userId: user.id,
            userEmail: user.email,
            userRole: user.role_code,
            action: "COLLECTION_REJECTED",
            entityType: "collection_transactions",
            entityId: existing.transaction_ref,
            details: sanitizeText(body.reason || "Rejected on inspection", 200),
          });
          return { status: "REJECTED", transaction_ref: existing.transaction_ref };
        }

        // VERIFY -> Atomically update collection status AND raw material inventory!
        db.prepare(
          "UPDATE collection_transactions SET status = 'VERIFIED', verified_by = ?, verified_at = datetime('now') WHERE id = ?"
        ).run(user.id, recordId);

        const inv = toPlainRow<{
          id: number;
          stock_received_kg: number;
          current_stock_kg: number;
          storage_location: string;
        }>(
          db
            .prepare("SELECT * FROM inventory WHERE plastic_category_code = ?")
            .get(existing.plastic_category_code)
        );
        if (!inv) throw new Error("INVENTORY_CATEGORY_MISSING");

        const newReceived = Number((inv.stock_received_kg + existing.net_weight_kg).toFixed(2));
        const newCurrent = Number((inv.current_stock_kg + existing.net_weight_kg).toFixed(2));

        db.prepare(
          "UPDATE inventory SET stock_received_kg = ?, current_stock_kg = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(newReceived, newCurrent, inv.id);

        const agency = toPlainRow<{ name: string }>(
          db.prepare("SELECT name FROM collection_agencies WHERE id = ?").get(existing.agency_id)
        );

        const invTxRef = generateRef("INV-RCV");
        db.prepare(
          `INSERT INTO inventory_transactions
           (transaction_ref, plastic_category_code, tx_type, quantity_received_kg, quantity_issued_kg, balance_after_kg,
            supplier_name, agency_name, batch_ref, storage_location, processing_status, responsible_employee, notes, is_sample, created_by)
           VALUES (?, ?, 'RECEIVE', ?, 0, ?, ?, ?, ?, ?, 'VERIFIED_INTAKE', ?, ?, 0, ?)`
        ).run(
          invTxRef,
          existing.plastic_category_code,
          existing.net_weight_kg,
          newCurrent,
          existing.supplier_name,
          agency?.name || "Collection Agency",
          existing.transaction_ref,
          inv.storage_location,
          user.full_name,
          `Auto-credited from verified collection ${existing.transaction_ref}`,
          user.id
        );

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "COLLECTION_VERIFIED",
          entityType: "collection_transactions",
          entityId: existing.transaction_ref,
          details: `Verified ${existing.net_weight_kg} kg of ${existing.plastic_category_code}; Inventory increased to ${newCurrent} kg`,
        });

        createNotification(db, {
          title: "Delivery Verified & Inventory Updated",
          message: `${existing.transaction_ref} (${existing.net_weight_kg} kg ${existing.plastic_category_code}) verified. Stock is now ${newCurrent.toLocaleString()} kg.`,
          severity: "SUCCESS",
          targetRole: "ALL",
          relatedModule: "inventory",
          relatedRef: existing.transaction_ref,
        });

        return {
          status: "VERIFIED",
          transaction_ref: existing.transaction_ref,
          newInventoryKg: newCurrent,
        };
      }

      // Authorized edit (only while PENDING_VERIFICATION)
      if (user.role_code === "COLLECTION_AGENCY" && user.agency_id !== existing.agency_id) {
        throw new Error("FORBIDDEN_EDIT");
      }
      if (existing.status === "VERIFIED" && user.role_code !== "SUPER_ADMIN") {
        throw new Error("CANNOT_EDIT_VERIFIED");
      }

      const gross = body.grossWeightKg !== undefined ? Number(body.grossWeightKg) : existing.gross_weight_kg;
      const tare = body.tareWeightKg !== undefined ? Number(body.tareWeightKg) : existing.tare_weight_kg;
      if (gross <= tare) throw new Error("INVALID_WEIGHTS");
      const net = Number((gross - tare).toFixed(2));

      db.prepare(
        `UPDATE collection_transactions
         SET gross_weight_kg = ?, tare_weight_kg = ?, net_weight_kg = ?, notes = COALESCE(?, notes)
         WHERE id = ?`
      ).run(gross, tare, net, body.notes ? sanitizeText(body.notes, 400) : null, recordId);

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "COLLECTION_UPDATED",
        entityType: "collection_transactions",
        entityId: existing.transaction_ref,
        details: `Updated net weight to ${net} kg`,
      });

      return { status: existing.status, transaction_ref: existing.transaction_ref, net_weight_kg: net };
    });

    emitRealtimeEvent({
      type: action === "VERIFY" ? "COLLECTION_VERIFIED" : "COLLECTION_CREATED",
      message: `Collection ${updated.transaction_ref} updated (${updated.status})`,
      payload: updated,
    });
    if (action === "VERIFY") {
      emitRealtimeEvent({
        type: "INVENTORY_UPDATED",
        message: `Inventory updated from verified collection ${updated.transaction_ref}`,
      });
    }

    return NextResponse.json({ result: updated });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Record not found" }, { status: 404 });
      if (err.message === "FORBIDDEN_VERIFY" || err.message === "FORBIDDEN_EDIT")
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      if (err.message === "ALREADY_PROCESSED")
        return NextResponse.json({ error: "Delivery has already been processed." }, { status: 400 });
      if (err.message === "CANNOT_EDIT_VERIFIED")
        return NextResponse.json({ error: "Verified deliveries can only be adjusted by Super Admin." }, { status: 403 });
      if (err.message === "INVALID_WEIGHTS")
        return NextResponse.json({ error: "Gross weight must exceed tare weight." }, { status: 400 });
    }
    console.error("Collection PATCH error:", err);
    return NextResponse.json({ error: "Failed to update collection" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireModuleAccess("waste-collection");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Only Super Admin or Recycling Company can archive records." }, { status: 403 });
  }

  const { id } = await context.params;
  const recordId = Number(id);

  runInTransaction((db) => {
    const existing = toPlainRow<{ transaction_ref: string; status: string }>(
      db.prepare("SELECT transaction_ref, status FROM collection_transactions WHERE id = ? AND archived_at IS NULL").get(recordId)
    );
    if (!existing) throw new Error("NOT_FOUND");
    db.prepare("UPDATE collection_transactions SET archived_at = datetime('now') WHERE id = ?").run(recordId);
    logAudit(db, {
      userId: user.id,
      userEmail: user.email,
      userRole: user.role_code,
      action: "COLLECTION_ARCHIVED",
      entityType: "collection_transactions",
      entityId: existing.transaction_ref,
      details: "Soft-archived collection record for audit preservation",
    });
  });

  emitRealtimeEvent({ type: "COLLECTION_CREATED", message: "Collection record archived" });
  return NextResponse.json({ ok: true });
}
