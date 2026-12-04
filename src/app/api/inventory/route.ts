import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireModuleAccess("inventory");
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const category = sanitizeText(searchParams.get("category"), 40);
  const db = getDb();

  const items = toPlainRows(
    db
      .prepare(
        `SELECT i.*, pc.name AS category_name, pc.recyclable, pc.configurable_note,
                (i.current_stock_kg * i.unit_value_kes) AS total_valuation_kes,
                (i.opening_stock_kg + i.stock_received_kg - i.stock_issued_kg) AS formula_check_kg,
                CASE WHEN i.current_stock_kg <= i.low_stock_threshold_kg AND pc.recyclable = 1 THEN 1 ELSE 0 END AS is_low_stock
         FROM inventory i
         JOIN plastic_categories pc ON pc.code = i.plastic_category_code
         ${category ? "WHERE i.plastic_category_code = ?" : ""}
         ORDER BY i.id ASC`
      )
      .all(...(category ? [category] : []))
  );

  const transactions = toPlainRows(
    db
      .prepare(
        `SELECT it.*, pc.name AS category_name
         FROM inventory_transactions it
         JOIN plastic_categories pc ON pc.code = it.plastic_category_code
         ${category ? "WHERE it.plastic_category_code = ?" : ""}
         ORDER BY it.id DESC LIMIT 100`
      )
      .all(...(category ? [category] : []))
  );

  const totals = toPlainRow(
    db
      .prepare(
        `SELECT COALESCE(SUM(current_stock_kg), 0) AS total_stock_kg,
                COALESCE(SUM(current_stock_kg * unit_value_kes), 0) AS total_valuation_kes
         FROM inventory`
      )
      .get()
  );

  return NextResponse.json({ items, transactions, totals });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("inventory");
  if (auth.error) return auth.error;
  const { user } = auth;

  if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden: cannot adjust inventory" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const categoryCode = sanitizeText(body.plasticCategoryCode, 40);
    const txType = sanitizeText(body.txType, 20); // 'ADJUSTMENT' | 'LOSS' | 'RECEIVE' | 'ISSUE'
    const quantityKg = Number(body.quantityKg);
    const notes = sanitizeText(body.notes, 300);
    const storageLocation = sanitizeText(body.storageLocation, 140);
    const supplierName = sanitizeText(body.supplierName || "Stock Reconciliation", 140);

    if (!categoryCode || !["ADJUSTMENT", "LOSS", "RECEIVE", "ISSUE"].includes(txType)) {
      return NextResponse.json({ error: "Valid category and transaction type required." }, { status: 400 });
    }
    if (Number.isNaN(quantityKg) || quantityKg <= 0) {
      return NextResponse.json({ error: "Quantity must be greater than 0 kg." }, { status: 400 });
    }
    if (txType === "ADJUSTMENT" && user.role_code !== "SUPER_ADMIN" && !body.authorizedReason) {
      return NextResponse.json({ error: "Authorized adjustment reason required." }, { status: 400 });
    }

    const result = runInTransaction((db) => {
      const inv = toPlainRow<{
        id: number;
        stock_received_kg: number;
        stock_issued_kg: number;
        current_stock_kg: number;
        low_stock_threshold_kg: number;
        storage_location: string;
      }>(db.prepare("SELECT * FROM inventory WHERE plastic_category_code = ?").get(categoryCode));
      if (!inv) throw new Error("CATEGORY_NOT_FOUND");

      let newReceived = inv.stock_received_kg;
      let newIssued = inv.stock_issued_kg;
      let newStock = inv.current_stock_kg;
      let qtyIn = 0;
      let qtyOut = 0;

      if (txType === "RECEIVE") {
        qtyIn = quantityKg;
        newReceived += quantityKg;
        newStock += quantityKg;
      } else {
        // ISSUE, LOSS, or downward ADJUSTMENT -> NEVER allow negative stock!
        if (inv.current_stock_kg < quantityKg) {
          throw new Error("NEGATIVE_STOCK_BLOCKED");
        }
        qtyOut = quantityKg;
        newIssued += quantityKg;
        newStock -= quantityKg;
      }

      newReceived = Number(newReceived.toFixed(2));
      newIssued = Number(newIssued.toFixed(2));
      newStock = Number(newStock.toFixed(2));

      db.prepare(
        `UPDATE inventory
         SET stock_received_kg = ?, stock_issued_kg = ?, current_stock_kg = ?,
             storage_location = COALESCE(NULLIF(?, ''), storage_location), updated_at = datetime('now')
         WHERE id = ?`
      ).run(newReceived, newIssued, newStock, storageLocation, inv.id);

      const ref = generateRef("INV");
      db.prepare(
        `INSERT INTO inventory_transactions
         (transaction_ref, plastic_category_code, tx_type, quantity_received_kg, quantity_issued_kg, balance_after_kg,
          supplier_name, agency_name, storage_location, processing_status, responsible_employee, notes, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'TWENDE GREEN Plant', ?, ?, ?, ?, 0, ?)`
      ).run(
        ref,
        categoryCode,
        txType,
        qtyIn,
        qtyOut,
        newStock,
        supplierName,
        storageLocation || inv.storage_location,
        txType,
        user.full_name,
        notes || `${txType} recorded by ${user.full_name}`,
        user.id
      );

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: `INVENTORY_${txType}`,
        entityType: "inventory",
        entityId: categoryCode,
        details: `${txType} ${quantityKg} kg -> New balance ${newStock} kg. ${notes}`,
      });

      if (newStock <= inv.low_stock_threshold_kg) {
        createNotification(db, {
          title: `Low Stock Alert: ${categoryCode}`,
          message: `${categoryCode} stock dropped to ${newStock} kg (threshold: ${inv.low_stock_threshold_kg} kg).`,
          severity: "ALERT",
          targetRole: "RECYCLING_COMPANY",
          relatedModule: "inventory",
          relatedRef: ref,
        });
      }

      return { transaction_ref: ref, current_stock_kg: newStock };
    });

    emitRealtimeEvent({
      type: "INVENTORY_UPDATED",
      message: `${categoryCode} inventory updated (${result.current_stock_kg} kg)`,
      payload: result,
    });

    return NextResponse.json({ result }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "NEGATIVE_STOCK_BLOCKED") {
      return NextResponse.json(
        { error: "Operation blocked: issuing more material than available would result in negative inventory." },
        { status: 400 }
      );
    }
    console.error("Inventory POST error:", err);
    return NextResponse.json({ error: "Failed to record inventory transaction." }, { status: 500 });
  }
}
