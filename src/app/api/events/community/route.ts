import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("events");
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  const events = toPlainRows(
    db.prepare("SELECT * FROM community_events ORDER BY event_date DESC").all()
  );
  const volunteers = toPlainRows(
    db.prepare("SELECT * FROM volunteers ORDER BY total_waste_collected_kg DESC").all()
  );

  let myRegistrations: unknown[] = [];
  if (user.volunteer_id) {
    myRegistrations = toPlainRows(
      db
        .prepare("SELECT * FROM event_participants WHERE volunteer_id = ?")
        .all(user.volunteer_id)
    );
  }

  return NextResponse.json({ events, volunteers, myRegistrations });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("events");
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();
    const action = sanitizeText(body.action || "CREATE_EVENT", 30);

    if (action === "REGISTER_VOLUNTEER") {
      const eventId = Number(body.eventId);
      const wasteContributedKg = Number(body.wasteContributedKg || 0);
      const notes = sanitizeText(body.notes, 200);

      if (!eventId) {
        return NextResponse.json({ error: "Event ID is required." }, { status: 400 });
      }

      const res = runInTransaction((db) => {
        let volId = user.volunteer_id;
        if (!volId) {
          // If an admin/user registers without a volunteer profile, create one or match by email
          const existingVol = toPlainRow<{ id: number }>(
            db.prepare("SELECT id FROM volunteers WHERE email = ?").get(user.email)
          );
          if (existingVol) {
            volId = existingVol.id;
          } else {
            const vRes = db
              .prepare("INSERT INTO volunteers (full_name, phone, email, county, is_sample) VALUES (?, ?, ?, 'Nairobi', 0)")
              .run(user.full_name, user.phone || "+254 700 000 000", user.email);
            volId = Number(vRes.lastInsertRowid);
          }
        }

        const ev = toPlainRow<{ id: number; name: string; status: string }>(
          db.prepare("SELECT id, name, status FROM community_events WHERE id = ?").get(eventId)
        );
        if (!ev) throw new Error("EVENT_NOT_FOUND");

        const existingPart = toPlainRow<{ id: number }>(
          db.prepare("SELECT id FROM event_participants WHERE event_id = ? AND volunteer_id = ?").get(eventId, volId)
        );

        const attendanceStatus = wasteContributedKg > 0 ? "ATTENDED" : "REGISTERED";
        if (existingPart) {
          db.prepare(
            "UPDATE event_participants SET attendance_status = ?, waste_contributed_kg = waste_contributed_kg + ?, notes = COALESCE(?, notes) WHERE id = ?"
          ).run(attendanceStatus, wasteContributedKg, notes || null, existingPart.id);
        } else {
          db.prepare(
            "INSERT INTO event_participants (event_id, volunteer_id, attendance_status, waste_contributed_kg, notes) VALUES (?, ?, ?, ?, ?)"
          ).run(eventId, volId, attendanceStatus, wasteContributedKg, notes);

          db.prepare(
            "UPDATE community_events SET registered_volunteers = registered_volunteers + 1 WHERE id = ?"
          ).run(eventId);
        }

        if (wasteContributedKg > 0) {
          db.prepare(
            "UPDATE community_events SET participating_volunteers = participating_volunteers + 1, waste_collected_kg = waste_collected_kg + ? WHERE id = ?"
          ).run(wasteContributedKg, eventId);
          db.prepare(
            "UPDATE volunteers SET total_events_attended = total_events_attended + 1, total_waste_collected_kg = total_waste_collected_kg + ? WHERE id = ?"
          ).run(wasteContributedKg, volId);
        }

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "VOLUNTEER_EVENT_PARTICIPATION",
          entityType: "community_events",
          entityId: eventId,
          details: `${user.full_name} ${attendanceStatus} (${wasteContributedKg} kg contributed)`,
        });

        return { eventName: ev.name, attendanceStatus };
      });

      emitRealtimeEvent({
        type: "EVENT_UPDATED",
        message: `Volunteer participation updated for ${res.eventName}`,
      });
      return NextResponse.json({ result: res }, { status: 201 });
    }

    // Creating a community event requires Admin / Recycling Company / Environmental Org
    if (!["SUPER_ADMIN", "RECYCLING_COMPANY", "ENVIRONMENTAL_ORG"].includes(user.role_code)) {
      return NextResponse.json({ error: "Forbidden: cannot create community events." }, { status: 403 });
    }

    const name = sanitizeText(body.name, 140);
    const eventType = sanitizeText(body.eventType || "Community clean-up campaigns", 80);
    const eventDate = body.eventDate ? new Date(body.eventDate).toISOString() : new Date().toISOString();
    const venue = sanitizeText(body.venue, 160);
    const county = sanitizeText(body.county || "Nairobi", 80);
    const description = sanitizeText(body.description, 500);
    const organizer = sanitizeText(body.organizer || user.full_name, 140);
    const plasticCategories = sanitizeText(body.plasticCategoriesCollected || "HDPE, PET", 120);

    if (!name || !venue) {
      return NextResponse.json({ error: "Event name and venue are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const code = generateRef("EVT");
      const r = db
        .prepare(
          `INSERT INTO community_events
           (event_code, name, event_type, event_date, venue, county, description, organizer, plastic_categories_collected, status, is_sample, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPCOMING', 0, ?)`
        )
        .run(code, name, eventType, eventDate, venue, county, description, organizer, plasticCategories, user.id);

      createNotification(db, {
        title: `New Community Event: ${name}`,
        message: `Scheduled at ${venue} (${county}). Volunteers can now register.`,
        severity: "INFO",
        targetRole: "VOLUNTEER",
        relatedModule: "events",
        relatedRef: code,
      });

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "EVENT_CREATED",
        entityType: "community_events",
        entityId: code,
        details: `${name} at ${venue}`,
      });

      return { id: Number(r.lastInsertRowid), event_code: code };
    });

    emitRealtimeEvent({ type: "EVENT_UPDATED", message: `New community event ${name} created` });
    return NextResponse.json({ event: created }, { status: 201 });
  } catch (err) {
    console.error("Events POST error:", err);
    return NextResponse.json({ error: "Failed to process event action." }, { status: 500 });
  }
}
