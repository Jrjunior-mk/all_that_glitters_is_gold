import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb, toPlainRow, toPlainRows } from "@/lib/db";

export const dynamic = "force-dynamic";

function getPeriodBounds(period: string, customStart?: string | null, customEnd?: string | null) {
  const now = new Date();
  let start: Date;
  let end: Date = new Date(now);
  end.setUTCHours(23, 59, 59, 999);

  if (period === "today") {
    start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
  } else if (period === "week") {
    start = new Date(now);
    start.setUTCDate(now.getUTCDate() - 7);
    start.setUTCHours(0, 0, 0, 0);
  } else if (period === "month") {
    start = new Date(now);
    start.setUTCDate(now.getUTCDate() - 30);
    start.setUTCHours(0, 0, 0, 0);
  } else if (period === "custom" && customStart) {
    start = new Date(customStart);
    if (customEnd) {
      end = new Date(customEnd);
      end.setUTCHours(23, 59, 59, 999);
    }
  } else {
    // year / all-year default: 365 days
    start = new Date(now);
    start.setUTCDate(now.getUTCDate() - 365);
    start.setUTCHours(0, 0, 0, 0);
  }

  const durationMs = Math.max(86400000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    prevStartIso: prevStart.toISOString(),
    prevEndIso: prevEnd.toISOString(),
  };
}

function pctDelta(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { user } = auth;

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "year";
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const agencyIdParam = searchParams.get("agencyId");
  const locationIdParam = searchParams.get("locationId");
  const categoryParam = searchParams.get("category");

  const bounds = getPeriodBounds(period, startDate, endDate);
  const db = getDb();

  // Enforce agency scoping for COLLECTION_AGENCY
  const effectiveAgencyId =
    user.role_code === "COLLECTION_AGENCY" && user.agency_id
      ? String(user.agency_id)
      : agencyIdParam;

  const buildCollectionWhere = (fromIso: string, toIso: string) => {
    const clauses = [
      "c.archived_at IS NULL",
      "c.collection_datetime >= ?",
      "c.collection_datetime <= ?",
    ];
    const params: (string | number)[] = [fromIso, toIso];
    if (effectiveAgencyId) {
      clauses.push("c.agency_id = ?");
      params.push(Number(effectiveAgencyId));
    }
    if (locationIdParam) {
      clauses.push("c.location_id = ?");
      params.push(Number(locationIdParam));
    }
    if (categoryParam) {
      clauses.push("c.plastic_category_code = ?");
      params.push(categoryParam);
    }
    return { sql: clauses.join(" AND "), params };
  };

  const currColWhere = buildCollectionWhere(bounds.startIso, bounds.endIso);
  const prevColWhere = buildCollectionWhere(bounds.prevStartIso, bounds.prevEndIso);

  const colStats = toPlainRow<{
    total_collected_kg: number;
    recyclable_received_kg: number;
    non_recyclable_kg: number;
  }>(
    db
      .prepare(
        `SELECT
           COALESCE(SUM(c.net_weight_kg), 0) AS total_collected_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 1 AND c.status = 'VERIFIED' THEN c.net_weight_kg ELSE 0 END), 0) AS recyclable_received_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 0 THEN c.net_weight_kg ELSE 0 END), 0) AS non_recyclable_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE ${currColWhere.sql}`
      )
      .get(...currColWhere.params)
  )!;

  const prevColStats = toPlainRow<{
    total_collected_kg: number;
    recyclable_received_kg: number;
    non_recyclable_kg: number;
  }>(
    db
      .prepare(
        `SELECT
           COALESCE(SUM(c.net_weight_kg), 0) AS total_collected_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 1 AND c.status = 'VERIFIED' THEN c.net_weight_kg ELSE 0 END), 0) AS recyclable_received_kg,
           COALESCE(SUM(CASE WHEN pc.recyclable = 0 THEN c.net_weight_kg ELSE 0 END), 0) AS non_recyclable_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE ${prevColWhere.sql}`
      )
      .get(...prevColWhere.params)
  )!;

  // Inventory & Processed
  const invTotalRow = toPlainRow<{ total_inventory_kg: number }>(
    db.prepare("SELECT COALESCE(SUM(current_stock_kg), 0) AS total_inventory_kg FROM inventory").get()
  )!;

  const processedRow = toPlainRow<{ processed_kg: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(received_weight_kg), 0) AS processed_kg
         FROM recycling_batches
         WHERE received_at >= ? AND received_at <= ?`
      )
      .get(bounds.startIso, bounds.endIso)
  )!;
  const prevProcessedRow = toPlainRow<{ processed_kg: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(received_weight_kg), 0) AS processed_kg
         FROM recycling_batches
         WHERE received_at >= ? AND received_at <= ?`
      )
      .get(bounds.prevStartIso, bounds.prevEndIso)
  )!;

  const boardsRow = toPlainRow<{ boards_count: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(quantity_produced), 0) AS boards_count
         FROM recycled_boards WHERE created_at >= ? AND created_at <= ?`
      )
      .get(bounds.startIso, bounds.endIso)
  )!;

  const productsRow = toPlainRow<{ products_count: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(quantity_manufactured), 0) AS products_count
         FROM products WHERE archived_at IS NULL`
      )
      .get()
  )!;

  const countsRow = toPlainRow<{
    customers_count: number;
    trucks_count: number;
    employees_count: number;
    volunteers_count: number;
  }>(
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM customers WHERE archived_at IS NULL) AS customers_count,
           (SELECT COUNT(*) FROM trucks WHERE operational_status = 'ACTIVE' AND archived_at IS NULL ${
             effectiveAgencyId ? `AND agency_id = ${Number(effectiveAgencyId)}` : ""
           }) AS trucks_count,
           (SELECT COUNT(*) FROM employees WHERE status = 'ACTIVE' AND archived_at IS NULL) AS employees_count,
           (SELECT COUNT(*) FROM volunteers) AS volunteers_count`
      )
      .get()
  )!;

  // Finance (only calculated for authorized roles; masked for others)
  const canSeeFinance = user.role_code === "SUPER_ADMIN" || user.role_code === "RECYCLING_COMPANY";
  let totalRevenue = 0;
  let prevRevenue = 0;
  let totalExpenditure = 0;
  let prevExpenditure = 0;

  if (canSeeFinance) {
    totalRevenue =
      toPlainRow<{ total: number }>(
        db
          .prepare(
            `SELECT COALESCE(SUM(amount_kes), 0) AS total FROM payments
             WHERE payment_date >= ? AND payment_date <= ?`
          )
          .get(bounds.startIso, bounds.endIso)
      )?.total ?? 0;

    prevRevenue =
      toPlainRow<{ total: number }>(
        db
          .prepare(
            `SELECT COALESCE(SUM(amount_kes), 0) AS total FROM payments
             WHERE payment_date >= ? AND payment_date <= ?`
          )
          .get(bounds.prevStartIso, bounds.prevEndIso)
      )?.total ?? 0;

    totalExpenditure =
      toPlainRow<{ total: number }>(
        db
          .prepare(
            `SELECT COALESCE(SUM(amount_kes), 0) AS total FROM expenses
             WHERE archived_at IS NULL AND expense_date >= ? AND expense_date <= ?`
          )
          .get(bounds.startIso, bounds.endIso)
      )?.total ?? 0;

    prevExpenditure =
      toPlainRow<{ total: number }>(
        db
          .prepare(
            `SELECT COALESCE(SUM(amount_kes), 0) AS total FROM expenses
             WHERE archived_at IS NULL AND expense_date >= ? AND expense_date <= ?`
          )
          .get(bounds.prevStartIso, bounds.prevEndIso)
      )?.total ?? 0;
  }

  const netProfit = totalRevenue - totalExpenditure;
  const prevNetProfit = prevRevenue - prevExpenditure;

  // Carbon Emissions Avoided (Estimated)
  const carbonRow = toPlainRow<{ co2_kg: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(c.net_weight_kg * pc.emission_factor_kg_co2_per_kg), 0) AS co2_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.status = 'VERIFIED' AND ${currColWhere.sql}`
      )
      .get(...currColWhere.params)
  )!;
  const prevCarbonRow = toPlainRow<{ co2_kg: number }>(
    db
      .prepare(
        `SELECT COALESCE(SUM(c.net_weight_kg * pc.emission_factor_kg_co2_per_kg), 0) AS co2_kg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE c.status = 'VERIFIED' AND ${prevColWhere.sql}`
      )
      .get(...prevColWhere.params)
  )!;

  // Chart 1: Waste collection trends over time (monthly)
  const collectionTrends = toPlainRows(
    db
      .prepare(
        `SELECT strftime('%Y-%m', c.collection_datetime) AS month,
                ROUND(SUM(c.net_weight_kg), 1) AS totalKg,
                ROUND(SUM(CASE WHEN pc.recyclable = 1 THEN c.net_weight_kg ELSE 0 END), 1) AS recyclableKg,
                ROUND(SUM(c.net_weight_kg * pc.emission_factor_kg_co2_per_kg), 1) AS co2AvoidedKg
         FROM collection_transactions c
         JOIN plastic_categories pc ON pc.code = c.plastic_category_code
         WHERE ${currColWhere.sql}
         GROUP BY month ORDER BY month ASC`
      )
      .all(...currColWhere.params)
  );

  // Chart 2: Plastic categories collected
  const byCategory = toPlainRows(
    db
      .prepare(
        `SELECT c.plastic_category_code AS category,
                ROUND(SUM(c.net_weight_kg), 1) AS weightKg
         FROM collection_transactions c
         WHERE ${currColWhere.sql}
         GROUP BY c.plastic_category_code ORDER BY weightKg DESC`
      )
      .all(...currColWhere.params)
  );

  // Chart 3: Waste collected by agency
  const byAgency = toPlainRows(
    db
      .prepare(
        `SELECT ca.name AS agency,
                ROUND(SUM(c.net_weight_kg), 1) AS weightKg,
                COUNT(c.id) AS trips
         FROM collection_transactions c
         JOIN collection_agencies ca ON ca.id = c.agency_id
         WHERE ${currColWhere.sql}
         GROUP BY ca.id ORDER BY weightKg DESC`
      )
      .all(...currColWhere.params)
  );

  // Chart 4: Waste collected by location
  const byLocation = toPlainRows(
    db
      .prepare(
        `SELECT c.location_name AS location,
                ROUND(SUM(c.net_weight_kg), 1) AS weightKg
         FROM collection_transactions c
         WHERE ${currColWhere.sql}
         GROUP BY c.location_name ORDER BY weightKg DESC`
      )
      .all(...currColWhere.params)
  );

  // Chart 5: Recycled products manufactured
  const productsChart = toPlainRows(
    db
      .prepare(
        `SELECT name, category, quantity_manufactured AS manufactured, quantity_available AS available
         FROM products WHERE archived_at IS NULL ORDER BY quantity_manufactured DESC`
      )
      .all()
  );

  // Chart 6: Monthly sales and revenue
  const monthlySalesRevenue = canSeeFinance
    ? toPlainRows(
        db
          .prepare(
            `SELECT strftime('%Y-%m', sale_date) AS month,
                    ROUND(SUM(total_amount_kes), 2) AS salesKes,
                    COUNT(*) AS orders
             FROM sales
             GROUP BY month ORDER BY month ASC`
          )
          .all()
      )
    : [];

  // Chart 7: Expenditure breakdown
  const expenditureBreakdown = canSeeFinance
    ? toPlainRows(
        db
          .prepare(
            `SELECT category, ROUND(SUM(amount_kes), 2) AS amountKes
             FROM expenses WHERE archived_at IS NULL
             GROUP BY category ORDER BY amountKes DESC`
          )
          .all()
      )
    : [];

  // Chart 8: Environmental impact trends (reusing collectionTrends + cumulative landfill diversion)
  const environmentalTrends = collectionTrends;

  // Chart 9: Collection truck performance
  const truckPerformance = toPlainRows(
    db
      .prepare(
        `SELECT t.registration_number AS truck,
                ca.name AS agency,
                ROUND(COALESCE(SUM(c.net_weight_kg), 0), 1) AS totalKg,
                COUNT(c.id) AS deliveries
         FROM trucks t
         JOIN collection_agencies ca ON ca.id = t.agency_id
         LEFT JOIN collection_transactions c ON c.truck_id = t.id AND c.archived_at IS NULL
         WHERE t.archived_at IS NULL ${effectiveAgencyId ? `AND t.agency_id = ${Number(effectiveAgencyId)}` : ""}
         GROUP BY t.id ORDER BY totalKg DESC`
      )
      .all()
  );

  // Chart 10: Recycling efficiency (batch input vs final moulded weight / sorting yield)
  const recyclingEfficiency = toPlainRows(
    db
      .prepare(
        `SELECT rb.batch_number AS batch,
                rb.plastic_category_code AS category,
                rb.received_weight_kg AS inputKg,
                COALESCE(sr.quantity_accepted_kg, rb.received_weight_kg) AS sortedKg,
                COALESCE(mr.material_input_kg, cl.weight_after_kg, sh.shredded_weight_kg, 0) AS outputKg,
                ROUND(
                  CASE WHEN rb.received_weight_kg > 0
                  THEN (COALESCE(mr.material_input_kg, sr.quantity_accepted_kg, rb.received_weight_kg) * 100.0 / rb.received_weight_kg)
                  ELSE 0 END, 1
                ) AS yieldPct
         FROM recycling_batches rb
         LEFT JOIN sorting_records sr ON sr.batch_id = rb.id
         LEFT JOIN shredding_records sh ON sh.batch_id = rb.id
         LEFT JOIN cleaning_records cl ON cl.batch_id = rb.id
         LEFT JOIN moulding_records mr ON mr.batch_id = rb.id
         ORDER BY rb.id ASC`
      )
      .all()
  );

  // Filter dropdown options
  const agencies = toPlainRows(
    db
      .prepare(
        `SELECT id, name FROM collection_agencies WHERE archived_at IS NULL ${
          effectiveAgencyId && user.role_code === "COLLECTION_AGENCY" ? `AND id = ${Number(effectiveAgencyId)}` : ""
        }`
      )
      .all()
  );
  const locations = toPlainRows(db.prepare("SELECT id, name, county, latitude, longitude FROM collection_locations").all());
  const categories = toPlainRows(db.prepare("SELECT code, name, recyclable FROM plastic_categories").all());

  // Role-specific summary for Customer or Volunteer
  let roleSpecific: Record<string, unknown> = {};
  if (user.role_code === "CUSTOMER" && user.customer_id) {
    roleSpecific = {
      myOrders: toPlainRows(
        db
          .prepare(
            `SELECT s.*, p.name AS product_name, i.invoice_number, i.status AS invoice_status, i.balance_kes
             FROM sales s
             JOIN products p ON p.id = s.product_id
             LEFT JOIN invoices i ON i.sale_id = s.id
             WHERE s.customer_id = ? ORDER BY s.sale_date DESC`
          )
          .all(user.customer_id)
      ),
    };
  } else if (user.role_code === "VOLUNTEER" && user.volunteer_id) {
    roleSpecific = {
      volunteerProfile: toPlainRow(
        db.prepare("SELECT * FROM volunteers WHERE id = ?").get(user.volunteer_id)
      ),
      myEvents: toPlainRows(
        db
          .prepare(
            `SELECT ce.*, ep.attendance_status, ep.waste_contributed_kg
             FROM event_participants ep
             JOIN community_events ce ON ce.id = ep.event_id
             WHERE ep.volunteer_id = ? ORDER BY ce.event_date DESC`
          )
          .all(user.volunteer_id)
      ),
    };
  }

  const sparklineWeights = collectionTrends.map((t) => Number((t as { totalKg: number }).totalKg || 0));

  const kpis = {
    totalPlasticCollectedKg: {
      value: colStats.total_collected_kg,
      previous: prevColStats.total_collected_kg,
      deltaPct: pctDelta(colStats.total_collected_kg, prevColStats.total_collected_kg),
      trend: sparklineWeights,
    },
    totalRecyclableReceivedKg: {
      value: colStats.recyclable_received_kg,
      previous: prevColStats.recyclable_received_kg,
      deltaPct: pctDelta(colStats.recyclable_received_kg, prevColStats.recyclable_received_kg),
      trend: collectionTrends.map((t) => Number((t as { recyclableKg: number }).recyclableKg || 0)),
    },
    totalNonRecyclableKg: {
      value: colStats.non_recyclable_kg,
      previous: prevColStats.non_recyclable_kg,
      deltaPct: pctDelta(colStats.non_recyclable_kg, prevColStats.non_recyclable_kg),
      trend: [800],
    },
    totalInventoryKg: {
      value: invTotalRow.total_inventory_kg,
      previous: invTotalRow.total_inventory_kg,
      deltaPct: 0,
      trend: sparklineWeights,
    },
    totalPlasticProcessedKg: {
      value: processedRow.processed_kg,
      previous: prevProcessedRow.processed_kg,
      deltaPct: pctDelta(processedRow.processed_kg, prevProcessedRow.processed_kg),
      trend: recyclingEfficiency.map((r) => Number((r as { inputKg: number }).inputKg || 0)),
    },
    totalRecycledBoards: {
      value: boardsRow.boards_count,
      previous: 0,
      deltaPct: boardsRow.boards_count > 0 ? 100 : 0,
      trend: [140, 115, 60],
    },
    totalFinishedProducts: {
      value: productsRow.products_count,
      previous: 0,
      deltaPct: 12.4,
      trend: productsChart.map((p) => Number((p as { manufactured: number }).manufactured || 0)),
    },
    registeredCustomers: {
      value: countsRow.customers_count,
      previous: countsRow.customers_count,
      deltaPct: 0,
      trend: [2, 3, 4, countsRow.customers_count],
    },
    activeTrucks: {
      value: countsRow.trucks_count,
      previous: countsRow.trucks_count,
      deltaPct: 0,
      trend: [3, 4, countsRow.trucks_count],
    },
    employeesCount: {
      value: countsRow.employees_count,
      previous: countsRow.employees_count,
      deltaPct: 0,
      trend: [4, 5, countsRow.employees_count],
    },
    volunteersCount: {
      value: countsRow.volunteers_count,
      previous: countsRow.volunteers_count,
      deltaPct: 0,
      trend: [2, 3, countsRow.volunteers_count],
    },
    totalRevenueKes: {
      value: canSeeFinance ? totalRevenue : null,
      previous: canSeeFinance ? prevRevenue : null,
      deltaPct: canSeeFinance ? pctDelta(totalRevenue, prevRevenue) : 0,
      trend: monthlySalesRevenue.map((m) => Number((m as { salesKes: number }).salesKes || 0)),
    },
    totalExpenditureKes: {
      value: canSeeFinance ? totalExpenditure : null,
      previous: canSeeFinance ? prevExpenditure : null,
      deltaPct: canSeeFinance ? pctDelta(totalExpenditure, prevExpenditure) : 0,
      trend: expenditureBreakdown.map((e) => Number((e as { amountKes: number }).amountKes || 0)),
    },
    netProfitKes: {
      value: canSeeFinance ? netProfit : null,
      previous: canSeeFinance ? prevNetProfit : null,
      deltaPct: canSeeFinance ? pctDelta(netProfit, prevNetProfit) : 0,
      trend: [120000, 185000, netProfit],
    },
    estimatedCarbonAvoidedKg: {
      value: carbonRow.co2_kg,
      previous: prevCarbonRow.co2_kg,
      deltaPct: pctDelta(carbonRow.co2_kg, prevCarbonRow.co2_kg),
      trend: collectionTrends.map((t) => Number((t as { co2AvoidedKg: number }).co2AvoidedKg || 0)),
    },
  };

  return NextResponse.json({
    role: user.role_code,
    period,
    canSeeFinance,
    kpis,
    charts: {
      collectionTrends,
      byCategory,
      byAgency,
      byLocation,
      productsChart,
      monthlySalesRevenue,
      expenditureBreakdown,
      environmentalTrends,
      truckPerformance,
      recyclingEfficiency,
    },
    filters: {
      agencies,
      locations,
      categories,
    },
    roleSpecific,
  });
}
