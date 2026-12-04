import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { runInTransaction, logAudit, createNotification, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["SUPER_ADMIN", "RECYCLING_COMPANY"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();
    const batchId = Number(body.batchId);
    const stage = sanitizeText(body.stage, 30); // SORTING | SHREDDING | CLEANING | PRESS_MOULDING | FAIL

    if (!batchId || !stage) {
      return NextResponse.json({ error: "batchId and stage are required." }, { status: 400 });
    }

    const result = runInTransaction((db) => {
      const batch = toPlainRow<{
        id: number;
        batch_number: string;
        plastic_category_code: string;
        received_weight_kg: number;
        current_stage: string;
        status: string;
      }>(db.prepare("SELECT * FROM recycling_batches WHERE id = ?").get(batchId));

      if (!batch) throw new Error("BATCH_NOT_FOUND");
      if (batch.status === "COMPLETED" || batch.status === "FAILED") {
        throw new Error("BATCH_ALREADY_CLOSED");
      }

      if (stage === "FAIL") {
        const reason = sanitizeText(body.reason || "Quality control rejection", 250);
        db.prepare("UPDATE recycling_batches SET status = 'FAILED', notes = COALESCE(notes, '') || ? WHERE id = ?").run(
          ` [FAILED at ${batch.current_stage}: ${reason}]`,
          batchId
        );
        createNotification(db, {
          title: `Production Batch Failed: ${batch.batch_number}`,
          message: `Batch ${batch.batch_number} failed at ${batch.current_stage}: ${reason}`,
          severity: "ALERT",
          targetRole: "SUPER_ADMIN",
          relatedModule: "production",
          relatedRef: batch.batch_number,
        });
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "BATCH_FAILED",
          entityType: "recycling_batches",
          entityId: batch.batch_number,
          details: reason,
        });
        return { batch_number: batch.batch_number, nextStage: batch.current_stage, status: "FAILED" };
      }

      // Enforce strict sequential workflow (users cannot bypass stages!)
      if (batch.current_stage !== stage) {
        throw new Error(`STAGE_ORDER_VIOLATION:${batch.current_stage}`);
      }

      if (stage === "SORTING") {
        const qtyReceived = Number(body.quantityReceivedKg ?? batch.received_weight_kg);
        const qtySorted = Number(body.quantitySortedKg ?? qtyReceived);
        const qtyAccepted = Number(body.quantityAcceptedKg);
        const qtyRejected = Number(body.quantityRejectedKg ?? Math.max(0, qtySorted - qtyAccepted));
        const sortingEmployee = sanitizeText(body.sortingEmployee || user.full_name, 120);
        const sortingDate = body.sortingDate ? new Date(body.sortingDate).toISOString() : new Date().toISOString();

        if (Number.isNaN(qtyAccepted) || qtyAccepted <= 0 || qtyAccepted + qtyRejected > qtyReceived + 0.01) {
          throw new Error("INVALID_SORT_WEIGHTS");
        }

        db.prepare(
          `INSERT INTO sorting_records
           (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(batchId, qtyReceived, qtySorted, qtyAccepted, qtyRejected, sortingEmployee, sortingDate, sanitizeText(body.notes, 250), user.id);

        db.prepare("UPDATE recycling_batches SET current_stage = 'SHREDDING' WHERE id = ?").run(batchId);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "STAGE_SORTING_COMPLETED",
          entityType: "recycling_batches",
          entityId: batch.batch_number,
          details: `Accepted ${qtyAccepted} kg, Rejected ${qtyRejected} kg`,
        });
        return { batch_number: batch.batch_number, nextStage: "SHREDDING", status: "IN_PROGRESS" };
      }

      if (stage === "SHREDDING") {
        const sortRec = toPlainRow<{ quantity_accepted_kg: number }>(
          db.prepare("SELECT quantity_accepted_kg FROM sorting_records WHERE batch_id = ?").get(batchId)
        );
        const inputWeight = Number(body.inputWeightKg ?? sortRec?.quantity_accepted_kg ?? batch.received_weight_kg);
        const shreddedWeight = Number(body.shreddedWeightKg);
        const materialLoss = Number(Math.max(0, inputWeight - shreddedWeight).toFixed(2));
        const machineId = sanitizeText(body.machineId || "SHR-NRB-01", 60);
        const operatorName = sanitizeText(body.operatorName || user.full_name, 120);
        const durationMinutes = Number(body.durationMinutes || 120);
        const shreddingDate = body.shreddingDate ? new Date(body.shreddingDate).toISOString() : new Date().toISOString();

        if (Number.isNaN(shreddedWeight) || shreddedWeight <= 0 || shreddedWeight > inputWeight) {
          throw new Error("INVALID_SHRED_WEIGHTS");
        }

        db.prepare(
          `INSERT INTO shredding_records
           (batch_id, input_weight_kg, shredded_weight_kg, material_loss_kg, machine_id, operator_name, duration_minutes, shredding_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(batchId, inputWeight, shreddedWeight, materialLoss, machineId, operatorName, durationMinutes, shreddingDate, sanitizeText(body.notes, 250), user.id);

        db.prepare("UPDATE recycling_batches SET current_stage = 'CLEANING' WHERE id = ?").run(batchId);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "STAGE_SHREDDING_COMPLETED",
          entityType: "recycling_batches",
          entityId: batch.batch_number,
          details: `Shredded ${shreddedWeight} kg (loss ${materialLoss} kg) on ${machineId}`,
        });
        return { batch_number: batch.batch_number, nextStage: "CLEANING", status: "IN_PROGRESS" };
      }

      if (stage === "CLEANING") {
        const shredRec = toPlainRow<{ shredded_weight_kg: number }>(
          db.prepare("SELECT shredded_weight_kg FROM shredding_records WHERE batch_id = ?").get(batchId)
        );
        const weightBefore = Number(body.weightBeforeKg ?? shredRec?.shredded_weight_kg ?? batch.received_weight_kg);
        const weightAfter = Number(body.weightAfterKg);
        const waterLiters = body.waterConsumptionLiters ? Number(body.waterConsumptionLiters) : null;
        const durationMinutes = Number(body.durationMinutes || 90);
        const rejectedContaminated = Number(Math.max(0, weightBefore - weightAfter).toFixed(2));
        const cleaningDate = body.cleaningDate ? new Date(body.cleaningDate).toISOString() : new Date().toISOString();

        if (Number.isNaN(weightAfter) || weightAfter <= 0 || weightAfter > weightBefore) {
          throw new Error("INVALID_CLEAN_WEIGHTS");
        }

        db.prepare(
          `INSERT INTO cleaning_records
           (batch_id, weight_before_kg, weight_after_kg, water_consumption_liters, duration_minutes, rejected_contaminated_kg, cleaning_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(batchId, weightBefore, weightAfter, waterLiters, durationMinutes, rejectedContaminated, cleaningDate, sanitizeText(body.notes, 250), user.id);

        db.prepare("UPDATE recycling_batches SET current_stage = 'PRESS_MOULDING' WHERE id = ?").run(batchId);
        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "STAGE_CLEANING_COMPLETED",
          entityType: "recycling_batches",
          entityId: batch.batch_number,
          details: `Cleaned ${weightAfter} kg (contaminated reject ${rejectedContaminated} kg)`,
        });
        return { batch_number: batch.batch_number, nextStage: "PRESS_MOULDING", status: "IN_PROGRESS" };
      }

      if (stage === "PRESS_MOULDING") {
        const cleanRec = toPlainRow<{ weight_after_kg: number }>(
          db.prepare("SELECT weight_after_kg FROM cleaning_records WHERE batch_id = ?").get(batchId)
        );
        const materialInput = Number(body.materialInputKg ?? cleanRec?.weight_after_kg ?? batch.received_weight_kg);
        const machineId = sanitizeText(body.machineId || "PM-HYD-01", 60);
        const operatorName = sanitizeText(body.operatorName || user.full_name, 120);
        const durationMinutes = Number(body.durationMinutes || 240);
        const energyKwh = body.energyKwh ? Number(body.energyKwh) : null;
        const boardsProduced = Number(body.boardsProduced);
        const dimensions = sanitizeText(body.boardDimensions || "2400mm x 1200mm", 60);
        const thicknessMm = Number(body.thicknessMm || 18);
        const finalBoardWeightKg = Number(body.finalBoardWeightKg || Number((materialInput / Math.max(1, boardsProduced)).toFixed(2)));
        const prodBatchNo = sanitizeText(body.productionBatchNumber, 60) || generateRef("BRD");
        const mouldingDate = body.mouldingDate ? new Date(body.mouldingDate).toISOString() : new Date().toISOString();

        if (Number.isNaN(boardsProduced) || boardsProduced <= 0) {
          throw new Error("INVALID_BOARDS_COUNT");
        }

        db.prepare(
          `INSERT INTO moulding_records
           (batch_id, material_input_kg, machine_id, operator_name, duration_minutes, energy_kwh, boards_produced, board_dimensions, thickness_mm, final_board_weight_kg, production_batch_number, moulding_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          batchId,
          materialInput,
          machineId,
          operatorName,
          durationMinutes,
          energyKwh,
          boardsProduced,
          dimensions,
          thicknessMm,
          finalBoardWeightKg,
          prodBatchNo,
          mouldingDate,
          sanitizeText(body.notes, 250),
          user.id
        );

        db.prepare(
          `INSERT INTO recycled_boards
           (production_batch_number, plastic_category_code, dimensions, thickness_mm, weight_per_board_kg, quantity_produced, quantity_available, unit_cost_kes, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1600, 0)`
        ).run(prodBatchNo, batch.plastic_category_code, dimensions, thicknessMm, finalBoardWeightKg, boardsProduced, boardsProduced);

        db.prepare("UPDATE recycling_batches SET current_stage = 'COMPLETED', status = 'COMPLETED', completed_at = datetime('now') WHERE id = ?").run(batchId);

        createNotification(db, {
          title: `Production Completed: ${boardsProduced} Boards`,
          message: `Batch ${batch.batch_number} completed press moulding and added ${boardsProduced} recycled boards (${prodBatchNo}) to board inventory.`,
          severity: "SUCCESS",
          targetRole: "ALL",
          relatedModule: "production",
          relatedRef: prodBatchNo,
        });

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "STAGE_MOULDING_COMPLETED",
          entityType: "recycled_boards",
          entityId: prodBatchNo,
          details: `Produced ${boardsProduced} boards (${dimensions}, ${thicknessMm}mm) from batch ${batch.batch_number}`,
        });

        return { batch_number: batch.batch_number, nextStage: "COMPLETED", status: "COMPLETED", boardsProduced, prodBatchNo };
      }

      throw new Error("UNKNOWN_STAGE");
    });

    emitRealtimeEvent({
      type: "BATCH_UPDATED",
      message: `Batch ${result.batch_number} advanced to ${result.nextStage}`,
      payload: result,
    });

    return NextResponse.json({ result });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith("STAGE_ORDER_VIOLATION:")) {
        const expected = err.message.split(":")[1];
        return NextResponse.json(
          { error: `Workflow stage cannot be skipped. Current expected stage is ${expected}.` },
          { status: 400 }
        );
      }
      if (err.message === "BATCH_NOT_FOUND") return NextResponse.json({ error: "Batch not found." }, { status: 404 });
      if (err.message === "BATCH_ALREADY_CLOSED") return NextResponse.json({ error: "Batch is already closed." }, { status: 400 });
      if (err.message.startsWith("INVALID_")) return NextResponse.json({ error: "Invalid weights or quantities entered for this stage." }, { status: 400 });
    }
    console.error("Stage update error:", err);
    return NextResponse.json({ error: "Failed to advance production stage." }, { status: 500 });
  }
}
