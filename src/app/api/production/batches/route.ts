import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth(["SUPER_ADMIN", "RECYCLING_COMPANY", "ENVIRONMENTAL_ORG"]);
  if (auth.error) return auth.error;

  const db = getDb();
  const batches = toPlainRows(
    db
      .prepare(
        `SELECT rb.*, pc.name AS category_name,
                sr.quantity_received_kg AS sort_received_kg, sr.quantity_sorted_kg, sr.quantity_accepted_kg AS sort_accepted_kg, sr.quantity_rejected_kg AS sort_rejected_kg, sr.sorting_employee, sr.sorting_date,
                sh.input_weight_kg AS shred_input_kg, sh.shredded_weight_kg, sh.material_loss_kg AS shred_loss_kg, sh.machine_id AS shred_machine, sh.operator_name AS shred_operator, sh.duration_minutes AS shred_duration, sh.shredding_date,
                cl.weight_before_kg AS clean_before_kg, cl.weight_after_kg AS clean_after_kg, cl.water_consumption_liters, cl.duration_minutes AS clean_duration, cl.rejected_contaminated_kg, cl.cleaning_date,
                mr.material_input_kg AS mould_input_kg, mr.machine_id AS mould_machine, mr.operator_name AS mould_operator, mr.duration_minutes AS mould_duration, mr.energy_kwh, mr.boards_produced, mr.board_dimensions, mr.thickness_mm, mr.final_board_weight_kg, mr.production_batch_number, mr.moulding_date
         FROM recycling_batches rb
         JOIN plastic_categories pc ON pc.code = rb.plastic_category_code
         LEFT JOIN sorting_records sr ON sr.batch_id = rb.id
         LEFT JOIN shredding_records sh ON sh.batch_id = rb.id
         LEFT JOIN cleaning_records cl ON cl.batch_id = rb.id
         LEFT JOIN moulding_records mr ON mr.batch_id = rb.id
         ORDER BY rb.id DESC`
      )
      .all()
  );

  const boards = toPlainRows(
    db.prepare("SELECT * FROM recycled_boards ORDER BY id DESC").all()
  );

  const inventory = toPlainRows(
    db
      .prepare(
        `SELECT i.plastic_category_code, i.current_stock_kg, pc.name AS category_name, pc.recyclable
         FROM inventory i JOIN plastic_categories pc ON pc.code = i.plastic_category_code
         WHERE pc.recyclable = 1`
      )
      .all()
  );

  const verifiedCollections = toPlainRows(
    db
      .prepare(
        `SELECT transaction_ref, plastic_category_code, net_weight_kg, location_name
         FROM collection_transactions WHERE status = 'VERIFIED' AND archived_at IS NULL
         ORDER BY id DESC LIMIT 30`
      )
      .all()
  );

  return NextResponse.json({ batches, boards, inventory, verifiedCollections });
}

// Stage 1: Receiving & issuing raw plastic from inventory to start a recycling batch
export async function POST(req: NextRequest) {
  const auth = await requireAuth(["SUPER_ADMIN", "RECYCLING_COMPANY"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();
    const categoryCode = sanitizeText(body.plasticCategoryCode, 40);
    const weightKg = Number(body.weightKg);
    const sourceCollectionRef = sanitizeText(body.sourceCollectionRef, 60);
    const notes = sanitizeText(body.notes, 300);

    if (!categoryCode || Number.isNaN(weightKg) || weightKg <= 0) {
      return NextResponse.json({ error: "Valid plastic category and positive weight (kg) are required." }, { status: 400 });
    }

    const batch = runInTransaction((db) => {
      const cat = toPlainRow<{ recyclable: number }>(
        db.prepare("SELECT recyclable FROM plastic_categories WHERE code = ?").get(categoryCode)
      );
      if (!cat) throw new Error("CATEGORY_NOT_FOUND");
      if (!cat.recyclable) throw new Error("NON_RECYCLABLE_BLOCKED");

      const inv = toPlainRow<{
        id: number;
        current_stock_kg: number;
        stock_issued_kg: number;
        low_stock_threshold_kg: number;
        storage_location: string;
      }>(db.prepare("SELECT * FROM inventory WHERE plastic_category_code = ?").get(categoryCode));

      if (!inv || inv.current_stock_kg < weightKg) {
        throw new Error("INSUFFICIENT_STOCK");
      }

      const newIssued = Number((inv.stock_issued_kg + weightKg).toFixed(2));
      const newStock = Number((inv.current_stock_kg - weightKg).toFixed(2));

      db.prepare(
        "UPDATE inventory SET stock_issued_kg = ?, current_stock_kg = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(newIssued, newStock, inv.id);

      const batchNumber = generateRef("BATCH");
      const batchRes = db
        .prepare(
          `INSERT INTO recycling_batches
           (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, notes, is_sample, created_by)
           VALUES (?, ?, ?, ?, 'SORTING', 'IN_PROGRESS', ?, ?, 0, ?)`
        )
        .run(batchNumber, categoryCode, sourceCollectionRef || null, weightKg, user.full_name, notes, user.id);

      const invTxRef = generateRef("INV-ISS");
      db.prepare(
        `INSERT INTO inventory_transactions
         (transaction_ref, plastic_category_code, tx_type, quantity_received_kg, quantity_issued_kg, balance_after_kg,
          supplier_name, agency_name, batch_ref, storage_location, processing_status, responsible_employee, notes, is_sample, created_by)
         VALUES (?, ?, 'ISSUE', 0, ?, ?, 'Internal Production', 'TWENDE GREEN Plant', ?, ?, 'ISSUED_TO_SORTING', ?, ?, 0, ?)`
      ).run(
        invTxRef,
        categoryCode,
        weightKg,
        newStock,
        batchNumber,
        inv.storage_location,
        user.full_name,
        `Issued ${weightKg} kg to production batch ${batchNumber}`,
        user.id
      );

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "BATCH_STARTED",
        entityType: "recycling_batches",
        entityId: batchNumber,
        details: `Issued ${weightKg} kg of ${categoryCode} from inventory (remaining: ${newStock} kg)`,
      });

      if (newStock <= inv.low_stock_threshold_kg) {
        createNotification(db, {
          title: `Low Stock Alert: ${categoryCode}`,
          message: `${categoryCode} inventory is now ${newStock} kg after issuing batch ${batchNumber}.`,
          severity: "ALERT",
          targetRole: "RECYCLING_COMPANY",
          relatedModule: "inventory",
          relatedRef: batchNumber,
        });
      }

      return { id: Number(batchRes.lastInsertRowid), batch_number: batchNumber, remaining_stock_kg: newStock };
    });

    emitRealtimeEvent({
      type: "INVENTORY_UPDATED",
      message: `Issued ${weightKg} kg of ${categoryCode} to batch ${batch.batch_number}`,
      payload: batch,
    });
    emitRealtimeEvent({
      type: "BATCH_UPDATED",
      message: `New batch ${batch.batch_number} entered Sorting stage`,
    });

    return NextResponse.json({ batch }, { status: 201 });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "INSUFFICIENT_STOCK") {
        return NextResponse.json(
          { error: "Insufficient raw material stock in inventory. Cannot issue more than available stock." },
          { status: 400 }
        );
      }
      if (err.message === "NON_RECYCLABLE_BLOCKED") {
        return NextResponse.json(
          { error: "Non-recyclable material cannot be issued to recycling production." },
          { status: 400 }
        );
      }
    }
    console.error("Create batch error:", err);
    return NextResponse.json({ error: "Failed to create production batch." }, { status: 500 });
  }
}
