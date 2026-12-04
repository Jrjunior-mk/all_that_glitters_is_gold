import { NextResponse } from "next/server";
import { getDb, toPlainRows, toPlainRow } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  ensureSeeded();
  const db = getDb();

  const wasteStats = toPlainRow<{
    total_collected_kg: number;
    total_recyclable_kg: number;
    verified_deliveries: number;
  }>(
    db
      .prepare(
        `SELECT
           COALESCE(SUM(c.net_weight_kg), 0) AS total_collected_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 1 THEN c.net_weight_kg ELSE 0 END), 0) AS total_recyclable_kg,
           COUNT(CASE WHEN c.status = 'VERIFIED' THEN 1 END) AS verified_deliveries
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.archived_at IS NULL`
      )
      .get()
  );

  const prodStats = toPlainRow<{
    boards_produced: number;
    products_manufactured: number;
  }>(
    db
      .prepare(
        `SELECT
           (SELECT COALESCE(SUM(quantity_produced), 0) FROM recycled_boards) AS boards_produced,
           (SELECT COALESCE(SUM(quantity_manufactured), 0) FROM products WHERE archived_at IS NULL) AS products_manufactured`
      )
      .get()
  );

  const co2Row = toPlainRow<{ estimated_co2_kg: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(c.net_weight_kg * pc.emission_factor_kg_co2_per_kg), 0) AS estimated_co2_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.status = 'VERIFIED' AND c.archived_at IS NULL`
      )
      .get()
  );

  const featuredProducts = toPlainRows(
    db
      .prepare(
        `SELECT id, product_code, name, category, description, selling_price_kes, quantity_available, quality_inspection_status
         FROM products WHERE archived_at IS NULL ORDER BY id ASC LIMIT 6`
      )
      .all()
  );

  const upcomingEvents = toPlainRows(
    db
      .prepare(
        `SELECT id, event_code, name, event_type, event_date, venue, county, registered_volunteers, status
         FROM community_events ORDER BY event_date ASC LIMIT 4`
      )
      .all()
  );

  return NextResponse.json({
    metrics: {
      totalCollectedKg: wasteStats?.total_collected_kg ?? 0,
      totalRecyclableKg: wasteStats?.total_recyclable_kg ?? 0,
      verifiedDeliveries: wasteStats?.verified_deliveries ?? 0,
      boardsProduced: prodStats?.boards_produced ?? 0,
      productsManufactured: prodStats?.products_manufactured ?? 0,
      estimatedCo2AvoidedKg: co2Row?.estimated_co2_kg ?? 0,
    },
    featuredProducts,
    upcomingEvents,
    isSampleData: true,
  });
}
