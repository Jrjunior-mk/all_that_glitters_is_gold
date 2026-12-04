import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRow } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

// IoT Integration Endpoint for Digital Weighbridges & Truck GPS Hardware
export async function POST(req: NextRequest) {
  ensureSeeded();
  const db = getDb();

  // Accept either valid IoT device API key header OR authenticated Admin/Recycling Company session
  const apiKey = req.headers.get("x-twende-iot-key");
  const expectedKeyRow = toPlainRow<{ value: string }>(
    db.prepare("SELECT value FROM system_settings WHERE key = 'iot_api_key'").get()
  );
  const currentUser = await getCurrentUser();
  const isAuthorizedSession =
    currentUser && ["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(currentUser.role_code);
  const isAuthorizedKey = apiKey && expectedKeyRow && apiKey === expectedKeyRow.value;

  if (!isAuthorizedKey && !isAuthorizedSession) {
    return NextResponse.json({ error: "Unauthorized IoT device or user." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const deviceId = sanitizeText(body.deviceId || "WB-NRB-01", 60);
    const deviceType = sanitizeText(body.deviceType || "WEIGHBRIDGE", 40);

    if (deviceType === "GPS_PING") {
      const truckReg = sanitizeText(body.truckRegistration, 30).toUpperCase();
      const lat = Number(body.latitude);
      const lng = Number(body.longitude);
      if (!truckReg || Number.isNaN(lat) || Number.isNaN(lng)) {
        return NextResponse.json({ error: "truckRegistration, latitude, and longitude required." }, { status: 400 });
      }
      runInTransaction((tx) => {
        tx.prepare("UPDATE trucks SET latitude = ?, longitude = ?, gps_device_id = ? WHERE registration_number = ?").run(
          lat,
          lng,
          deviceId,
          truckReg
        );
        tx.prepare(
          "INSERT INTO iot_telemetry_logs (device_id, device_type, payload_json, processed_status) VALUES (?, ?, ?, 'GPS_UPDATED')"
        ).run(deviceId, deviceType, JSON.stringify({ truckReg, lat, lng }));
      });
      emitRealtimeEvent({ type: "IOT_READING", message: `GPS telemetry received for ${truckReg}` });
      return NextResponse.json({ ok: true, truckReg, lat, lng });
    }

    // Weighbridge auto-capture -> creates a PENDING_VERIFICATION collection transaction
    const truckId = Number(body.truckId || 1);
    const grossWeightKg = Number(body.grossWeightKg);
    const tareWeightKg = Number(body.tareWeightKg || 300);
    const category = sanitizeText(body.plasticCategoryCode || "HDPE", 40);

    if (Number.isNaN(grossWeightKg) || grossWeightKg <= tareWeightKg) {
      return NextResponse.json({ error: "Valid grossWeightKg > tareWeightKg required." }, { status: 400 });
    }

    const netWeightKg = Number((grossWeightKg - tareWeightKg).toFixed(2));
    const txRef = generateRef("IOT-COL");

    const res = runInTransaction((tx) => {
      const truck = toPlainRow<{
        id: number;
        agency_id: number;
        registration_number: string;
        driver_id: number | null;
      }>(tx.prepare("SELECT id, agency_id, registration_number, driver_id FROM trucks WHERE id = ?").get(truckId));
      if (!truck) throw new Error("TRUCK_NOT_FOUND");

      const driver = truck.driver_id
        ? toPlainRow<{ full_name: string; national_id_or_ref: string }>(
            tx.prepare("SELECT full_name, national_id_or_ref FROM drivers WHERE id = ?").get(truck.driver_id)
          )
        : null;

      tx.prepare(
        `INSERT INTO collection_transactions
         (transaction_ref, collection_datetime, agency_id, truck_id, driver_id, driver_name, driver_ref,
          location_id, location_name, supplier_name, plastic_category_code,
          gross_weight_kg, tare_weight_kg, net_weight_kg, unit, notes, receiving_officer, status, iot_scale_id, is_sample, created_by)
         VALUES (?, datetime('now'), ?, ?, ?, ?, ?, 2, 'Industrial Area Lunga Lunga Plant', 'Automated Weighbridge Intake', ?, ?, ?, ?, 'kg', ?, 'IoT Weighbridge Bridge', 'PENDING_VERIFICATION', ?, 0, ?)`
      ).run(
        txRef,
        truck.agency_id,
        truck.id,
        truck.driver_id,
        driver?.full_name || "Assigned Driver",
        driver?.national_id_or_ref || "IOT-REF",
        category,
        grossWeightKg,
        tareWeightKg,
        netWeightKg,
        `Auto-captured via IoT scale ${deviceId}`,
        deviceId,
        currentUser?.id ?? null
      );

      tx.prepare(
        "INSERT INTO iot_telemetry_logs (device_id, device_type, payload_json, processed_status) VALUES (?, ?, ?, 'COLLECTION_LOGGED')"
      ).run(deviceId, deviceType, JSON.stringify({ txRef, truck: truck.registration_number, netWeightKg, category }));

      createNotification(tx, {
        title: `IoT Weighbridge Reading: ${txRef}`,
        message: `Scale ${deviceId} captured ${netWeightKg} kg (${category}) from ${truck.registration_number}. Ready for verification.`,
        severity: "INFO",
        targetRole: "RECYCLING_COMPANY",
        relatedModule: "waste-collection",
        relatedRef: txRef,
      });

      logAudit(tx, {
        userId: currentUser?.id ?? null,
        userEmail: currentUser?.email ?? `iot:${deviceId}`,
        userRole: currentUser?.role_code ?? "IOT_DEVICE",
        action: "IOT_WEIGHBRIDGE_CAPTURE",
        entityType: "collection_transactions",
        entityId: txRef,
        details: `Captured ${netWeightKg} kg from scale ${deviceId}`,
      });

      return { transaction_ref: txRef, net_weight_kg: netWeightKg, truck: truck.registration_number };
    });

    emitRealtimeEvent({
      type: "IOT_READING",
      message: `Weighbridge ${deviceId} logged ${res.net_weight_kg} kg (${res.transaction_ref})`,
      payload: res,
    });

    return NextResponse.json({ reading: res }, { status: 201 });
  } catch (err) {
    console.error("IoT endpoint error:", err);
    return NextResponse.json({ error: "Failed to process IoT telemetry." }, { status: 500 });
  }
}
