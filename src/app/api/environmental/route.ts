import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRow, toPlainRows } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("environmental");
  if (auth.error) return auth.error;
  const db = getDb();

  const factors = toPlainRows(db.prepare("SELECT * FROM plastic_categories ORDER BY id ASC").all());

  const summary = toPlainRow<{
    total_collected_kg: number;
    total_diverted_kg: number;
    total_non_recyclable_kg: number;
    estimated_co2_avoided_kg: number;
  }>(
    db
      .prepare(
        `SELECT
           COALESCE(SUM(c.net_weight_kg), 0) AS total_collected_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 1 AND c.status = 'VERIFIED' THEN c.net_weight_kg ELSE 0 END), 0) AS total_diverted_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 0 THEN c.net_weight_kg ELSE 0 END), 0) AS total_non_recyclable_kg,
           COALESCE(SUM(CASE WHEN c.status = 'VERIFIED' THEN c.net_weight_kg * pc.emission_factor_kg_co2_per_kg ELSE 0 END), 0) AS estimated_co2_avoided_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.archived_at IS NULL`
      )
      .get()
  )!;

  const recycledProcessedRow = toPlainRow<{ total_recycled_kg: number; boards_produced: number; products_manufactured: number }>(
    db
      .prepare(
        `SELECT
           (SELECT COALESCE(SUM(material_input_kg), 0) FROM moulding_records) AS total_recycled_kg,
           (SELECT COALESCE(SUM(quantity_produced), 0) FROM recycled_boards) AS boards_produced,
           (SELECT COALESCE(SUM(quantity_manufactured), 0) FROM products WHERE archived_at IS NULL) AS products_manufactured`
      )
      .get()
  )!;

  const communityRow = toPlainRow<{ campaigns_count: number; volunteer_participants: number; event_waste_kg: number }>(
    db
      .prepare(
        `SELECT
           COUNT(*) AS campaigns_count,
           COALESCE(SUM(participating_volunteers), 0) AS volunteer_participants,
           COALESCE(SUM(waste_collected_kg), 0) AS event_waste_kg
         FROM community_events`
      )
      .get()
  )!;

  const monthlyImpact = toPlainRows(
    db
      .prepare(
        `SELECT strftime('%Y-%m', c.collection_datetime) AS month,
                ROUND(SUM(c.net_weight_kg), 1) AS collectedKg,
                ROUND(SUM(CASE WHEN pc.recyclable = 1 AND c.status = 'VERIFIED' THEN c.net_weight_kg ELSE 0 END), 1) AS divertedKg,
                ROUND(SUM(CASE WHEN c.status = 'VERIFIED' THEN c.net_weight_kg * pc.emission_factor_kg_co2_per_kg ELSE 0 END), 1) AS estimatedCo2AvoidedKg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.archived_at IS NULL
         GROUP BY month ORDER BY month ASC`
      )
      .all()
  );

  const methodologySetting = toPlainRow<{ value: string }>(
    db.prepare("SELECT value FROM system_settings WHERE key = 'carbon_methodology'").get()
  );

  return NextResponse.json({
    summary: {
      ...summary,
      ...recycledProcessedRow,
      ...communityRow,
      landfillDiversionRatePct:
        summary.total_collected_kg > 0
          ? Number(((summary.total_diverted_kg / summary.total_collected_kg) * 100).toFixed(1))
          : 0,
    },
    factors,
    monthlyImpact,
    methodologyNote:
      methodologySetting?.value ||
      "Estimated using configurable EPA WARM / UNEP virgin plastic substitution emission factors (not directly measured emissions).",
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("environmental");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (user.role_code !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Only Super Administrator can configure carbon emission factors." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const code = sanitizeText(body.code, 40);
    const factor = Number(body.emissionFactor);
    const note = sanitizeText(body.configurableNote, 250);

    if (!code || Number.isNaN(factor) || factor < 0) {
      return NextResponse.json({ error: "Valid category code and non-negative emission factor required." }, { status: 400 });
    }

    runInTransaction((db) => {
      db.prepare(
        "UPDATE plastic_categories SET emission_factor_kg_co2_per_kg = ?, configurable_note = COALESCE(NULLIF(?, ''), configurable_note) WHERE code = ?"
      ).run(factor, note, code);

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "CARBON_FACTOR_UPDATED",
        entityType: "plastic_categories",
        entityId: code,
        details: `Updated emission factor to ${factor} kg CO2e/kg`,
      });
    });

    emitRealtimeEvent({ type: "SETTINGS_UPDATED", message: `Carbon emission factor updated for ${code}` });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Environmental POST error:", err);
    return NextResponse.json({ error: "Failed to update emission factor." }, { status: 500 });
  }
}
