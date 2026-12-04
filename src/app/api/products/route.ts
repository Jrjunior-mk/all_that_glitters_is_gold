import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("products");
  if (auth.error) return auth.error;

  const db = getDb();
  const products = toPlainRows(
    db.prepare("SELECT * FROM products WHERE archived_at IS NULL ORDER BY id ASC").all()
  );
  const boards = toPlainRows(
    db.prepare("SELECT * FROM recycled_boards WHERE quantity_available > 0 ORDER BY id ASC").all()
  );
  const productionOrders = toPlainRows(
    db
      .prepare(
        `SELECT po.*, p.name AS product_name, rb.production_batch_number
         FROM production_orders po
         JOIN products p ON p.id = po.product_id
         LEFT JOIN recycled_boards rb ON rb.id = po.board_batch_id
         ORDER BY po.id DESC LIMIT 50`
      )
      .all()
  );

  return NextResponse.json({ products, boards, productionOrders });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("products");
  if (auth.error) return auth.error;
  const { user } = auth;

  if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden: only Recycling Company or Admin can manage products." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const action = sanitizeText(body.action || "CREATE_PRODUCT", 30);

    if (action === "MANUFACTURE") {
      const productId = Number(body.productId);
      const boardBatchId = Number(body.boardBatchId);
      const quantityTargeted = Number(body.quantityTargeted);
      const quantityRejected = Number(body.quantityRejected || 0);
      const productionLossKg = Number(body.productionLossKg || 0);
      const qualityStatus = sanitizeText(body.qualityStatus || "PASSED", 30);
      const notes = sanitizeText(body.notes, 250);

      if (!productId || !boardBatchId || Number.isNaN(quantityTargeted) || quantityTargeted <= 0 || quantityRejected < 0 || quantityRejected > quantityTargeted) {
        return NextResponse.json({ error: "Valid product, board batch, and quantities are required." }, { status: 400 });
      }

      const res = runInTransaction((db) => {
        const product = toPlainRow<{
          id: number;
          name: string;
          boards_per_unit: number;
          production_cost_kes: number;
          quantity_manufactured: number;
          quantity_available: number;
        }>(db.prepare("SELECT * FROM products WHERE id = ? AND archived_at IS NULL").get(productId));
        if (!product) throw new Error("PRODUCT_NOT_FOUND");

        const boardBatch = toPlainRow<{
          id: number;
          production_batch_number: string;
          quantity_available: number;
        }>(db.prepare("SELECT * FROM recycled_boards WHERE id = ?").get(boardBatchId));
        if (!boardBatch) throw new Error("BOARD_BATCH_NOT_FOUND");

        const boardsNeeded = quantityTargeted * product.boards_per_unit;
        if (boardBatch.quantity_available < boardsNeeded) {
          throw new Error(`INSUFFICIENT_BOARDS:${boardBatch.quantity_available}:${boardsNeeded}`);
        }

        const quantityPassed = quantityTargeted - quantityRejected;
        const orderRef = generateRef("PO");
        const totalCost = quantityTargeted * product.production_cost_kes;

        // Deduct boards from board inventory
        db.prepare("UPDATE recycled_boards SET quantity_available = quantity_available - ? WHERE id = ?").run(
          boardsNeeded,
          boardBatchId
        );

        // Increase product stock
        db.prepare(
          `UPDATE products
           SET quantity_manufactured = quantity_manufactured + ?,
               quantity_available = quantity_available + ?,
               manufacturing_date = datetime('now'),
               quality_inspection_status = ?
           WHERE id = ?`
        ).run(quantityPassed, quantityPassed, qualityStatus, productId);

        db.prepare(
          `INSERT INTO production_orders
           (order_ref, product_id, board_batch_id, boards_consumed, quantity_targeted, quantity_passed, quantity_rejected, production_loss_kg, production_cost_total_kes, quality_status, manufacturing_date, supervisor, notes, is_sample, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, 0, ?)`
        ).run(
          orderRef,
          productId,
          boardBatchId,
          boardsNeeded,
          quantityTargeted,
          quantityPassed,
          quantityRejected,
          productionLossKg,
          totalCost,
          qualityStatus,
          user.full_name,
          notes,
          user.id
        );

        createNotification(db, {
          title: `Manufactured ${quantityPassed}x ${product.name}`,
          message: `Order ${orderRef} consumed ${boardsNeeded} boards from ${boardBatch.production_batch_number} and added ${quantityPassed} units to finished goods.`,
          severity: "SUCCESS",
          targetRole: "ALL",
          relatedModule: "products",
          relatedRef: orderRef,
        });

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "PRODUCT_MANUFACTURED",
          entityType: "production_orders",
          entityId: orderRef,
          details: `Manufactured ${quantityPassed} passed (${quantityRejected} rejected) of ${product.name}; consumed ${boardsNeeded} boards`,
        });

        return { order_ref: orderRef, boards_consumed: boardsNeeded, quantity_passed: quantityPassed };
      });

      emitRealtimeEvent({
        type: "PRODUCT_UPDATED",
        message: `Finished products manufactured (${res.order_ref})`,
        payload: res,
      });

      return NextResponse.json({ order: res }, { status: 201 });
    }

    // Create a new catalog product definition
    const name = sanitizeText(body.name, 120);
    const category = sanitizeText(body.category || "Furniture", 60);
    const description = sanitizeText(body.description, 400);
    const boardsPerUnit = Math.max(1, Number(body.boardsPerUnit || 2));
    const productionCostKes = Number(body.productionCostKes || 0);
    const sellingPriceKes = Number(body.sellingPriceKes || 0);
    const materialsDesc = sanitizeText(body.materialsConsumedDesc || `${boardsPerUnit} Recycled Plastic Boards`, 200);

    if (!name || sellingPriceKes <= 0) {
      return NextResponse.json({ error: "Product name and positive selling price (KES) are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const code = generateRef("PROD");
      const r = db
        .prepare(
          `INSERT INTO products
           (product_code, name, category, description, boards_per_unit, materials_consumed_desc, production_cost_kes, selling_price_kes, quantity_manufactured, quantity_available, quality_inspection_status, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'PASSED', 0)`
        )
        .run(code, name, category, description, boardsPerUnit, materialsDesc, productionCostKes, sellingPriceKes);

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "PRODUCT_CREATED",
        entityType: "products",
        entityId: code,
        details: `Created product ${name} at KES ${sellingPriceKes}`,
      });

      return { id: Number(r.lastInsertRowid), product_code: code };
    });

    emitRealtimeEvent({ type: "PRODUCT_UPDATED", message: `New product ${name} added to catalog` });
    return NextResponse.json({ product: created }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_BOARDS:")) {
      const [, avail, needed] = err.message.split(":");
      return NextResponse.json(
        { error: `Insufficient recycled boards in batch: ${avail} available, ${needed} required.` },
        { status: 400 }
      );
    }
    console.error("Products POST error:", err);
    return NextResponse.json({ error: "Failed to process product request." }, { status: 500 });
  }
}
