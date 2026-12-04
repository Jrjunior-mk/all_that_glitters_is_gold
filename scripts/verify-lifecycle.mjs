// End-to-end lifecycle verification test for TWENDE GREEN
const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";

function extractCookie(res) {
  const raw = res.headers.get("set-cookie");
  if (!raw) return "";
  return raw.split(";")[0];
}

async function req(path, opts = {}, cookie = "") {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, json, headers: res.headers };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [PASS] ${msg}`);
}

async function main() {
  console.log("1. Testing Public Landing Summary...");
  const pub = await req("/api/public/summary");
  assert(pub.ok && pub.json.metrics.totalCollectedKg > 0, "Public live DB metrics returned");

  console.log("2. Testing RBAC Isolation (Customer & Agency restrictions)...");
  const agencyLogin = await req("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "agency@twendegreen.co.ke", password: "Twende@2026" }),
  });
  assert(agencyLogin.ok, "Collection Agency login succeeded");
  const agencyCookie = extractCookie(agencyLogin);
  const agencyFin = await req("/api/finance", {}, agencyCookie);
  assert(agencyFin.status === 403, "Collection Agency blocked from organizational Finance (403)");
  const agencySettings = await req("/api/settings", {}, agencyCookie);
  assert(agencySettings.status === 403, "Collection Agency blocked from Super Admin Settings (403)");

  console.log("3. Logging in as Super Admin & capturing baseline KPIs...");
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "admin@twendegreen.co.ke", password: "Twende@2026" }),
  });
  assert(adminLogin.ok, "Super Admin login succeeded");
  const adminCookie = extractCookie(adminLogin);

  const dashBefore = await req("/api/dashboard?period=year", {}, adminCookie);
  const invBefore = await req("/api/inventory", {}, adminCookie);
  const hdpeBefore = invBefore.json.items.find((i) => i.plastic_category_code === "HDPE").current_stock_kg;
  const co2Before = dashBefore.json.kpis.estimatedCarbonAvoidedKg.value;
  const salesBefore = dashBefore.json.kpis.totalRevenueKes.value;
  console.log(`   Baseline HDPE=${hdpeBefore} kg, CO2=${co2Before} kg, Revenue=${salesBefore} KES`);

  console.log("4. Lifecycle Step 1: Truck delivers 500 kg of HDPE...");
  const colCreate = await req(
    "/api/collections",
    {
      method: "POST",
      body: JSON.stringify({
        agencyId: 1,
        truckId: 1,
        driverName: "Samuel Mwangi",
        driverRef: "ID-28491022",
        locationId: 2,
        locationName: "Industrial Area Lunga Lunga Plant",
        supplierName: "Westlands Hospitality Group",
        plasticCategoryCode: "HDPE",
        grossWeightKg: 850,
        tareWeightKg: 350,
        receivingOfficer: "Grace Muthoni",
        notes: "E2E automated lifecycle verification load",
      }),
    },
    agencyCookie
  );
  assert(colCreate.status === 201 && colCreate.json.collection.net_weight_kg === 500, "Created 500 kg HDPE collection (Gross 850 - Tare 350)");
  const colId = colCreate.json.collection.id;

  console.log("5. Lifecycle Step 2: Recycling Company verifies delivery -> Inventory increases by 500 kg...");
  const recLogin = await req("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "recycling@twendegreen.co.ke", password: "Twende@2026" }),
  });
  const recCookie = extractCookie(recLogin);

  const verifyRes = await req(
    `/api/collections/${colId}`,
    { method: "PATCH", body: JSON.stringify({ action: "VERIFY" }) },
    recCookie
  );
  assert(verifyRes.ok && verifyRes.json.result.newInventoryKg === hdpeBefore + 500, `Verified delivery; HDPE stock increased to ${hdpeBefore + 500} kg`);

  console.log("6. Negative Inventory Guard Check...");
  const negInv = await req(
    "/api/inventory",
    {
      method: "POST",
      body: JSON.stringify({
        plasticCategoryCode: "HDPE",
        txType: "ISSUE",
        quantityKg: 9999999,
        notes: "Should fail",
      }),
    },
    recCookie
  );
  assert(negInv.status === 400, "Negative inventory issuance blocked (400)");

  console.log("7. Lifecycle Step 3: Issue 100 kg HDPE to Batch -> Sorting -> Shredding -> Cleaning -> Press Moulding...");
  const batchRes = await req(
    "/api/production/batches",
    {
      method: "POST",
      body: JSON.stringify({
        plasticCategoryCode: "HDPE",
        weightKg: 100,
        sourceCollectionRef: colCreate.json.collection.transaction_ref,
      }),
    },
    recCookie
  );
  assert(batchRes.status === 201 && batchRes.json.batch.remaining_stock_kg === hdpeBefore + 400, "Issued 100 kg HDPE; inventory decreased accurately");
  const batchId = batchRes.json.batch.id;

  // Stage skip check
  const skipCheck = await req(
    "/api/production/stages",
    { method: "POST", body: JSON.stringify({ batchId, stage: "CLEANING", weightAfterKg: 90 }) },
    recCookie
  );
  assert(skipCheck.status === 400, "Skipping workflow stage (SORTING -> CLEANING) blocked (400)");

  const sortRes = await req(
    "/api/production/stages",
    {
      method: "POST",
      body: JSON.stringify({
        batchId,
        stage: "SORTING",
        quantityReceivedKg: 100,
        quantitySortedKg: 100,
        quantityAcceptedKg: 95,
        quantityRejectedKg: 5,
        sortingEmployee: "Rose Atieno",
      }),
    },
    recCookie
  );
  assert(sortRes.ok && sortRes.json.result.nextStage === "SHREDDING", "Sorting completed -> SHREDDING");

  const shredRes = await req(
    "/api/production/stages",
    {
      method: "POST",
      body: JSON.stringify({
        batchId,
        stage: "SHREDDING",
        shreddedWeightKg: 92,
        machineId: "SHR-NRB-01",
        operatorName: "Peter Kariuki",
        durationMinutes: 60,
      }),
    },
    recCookie
  );
  assert(shredRes.ok && shredRes.json.result.nextStage === "CLEANING", "Shredding completed -> CLEANING");

  const cleanRes = await req(
    "/api/production/stages",
    {
      method: "POST",
      body: JSON.stringify({
        batchId,
        stage: "CLEANING",
        weightAfterKg: 90,
        waterConsumptionLiters: 350,
        durationMinutes: 45,
      }),
    },
    recCookie
  );
  assert(cleanRes.ok && cleanRes.json.result.nextStage === "PRESS_MOULDING", "Cleaning completed -> PRESS_MOULDING");

  const mouldRes = await req(
    "/api/production/stages",
    {
      method: "POST",
      body: JSON.stringify({
        batchId,
        stage: "PRESS_MOULDING",
        machineId: "PM-HYD-01",
        operatorName: "Dennis Kipkemoi",
        durationMinutes: 120,
        energyKwh: 85,
        boardsProduced: 4,
        boardDimensions: "2400mm x 1200mm",
        thicknessMm: 18,
      }),
    },
    recCookie
  );
  assert(mouldRes.ok && mouldRes.json.result.boardsProduced === 4, "Press Moulding completed -> 4 recycled boards produced");

  console.log("8. Lifecycle Step 4: Convert Recycled Boards into Finished Products...");
  const prodList = await req("/api/products", {}, recCookie);
  const newBoardBatch = prodList.json.boards.find((b) => b.production_batch_number === mouldRes.json.result.prodBatchNo);
  const deskProduct = prodList.json.products[0];

  const mfgRes = await req(
    "/api/products",
    {
      method: "POST",
      body: JSON.stringify({
        action: "MANUFACTURE",
        productId: deskProduct.id,
        boardBatchId: newBoardBatch.id,
        quantityTargeted: 2,
        quantityRejected: 0,
        productionLossKg: 1.5,
      }),
    },
    recCookie
  );
  assert(mfgRes.ok && mfgRes.json.order.quantity_passed === 2, "Manufactured 2 finished desks consuming 4 boards");

  console.log("9. Lifecycle Step 5: Sell Products -> Generate Invoice -> Record Payment -> Verify Dashboards...");
  const saleRes = await req(
    "/api/finance",
    {
      method: "POST",
      body: JSON.stringify({
        action: "CREATE_SALE",
        customerId: 1,
        productId: deskProduct.id,
        quantity: 2,
        notes: "E2E verification order",
      }),
    },
    recCookie
  );
  assert(saleRes.status === 201 && saleRes.json.sale.invoice_number, `Sale & invoice ${saleRes.json.sale.invoice_number} generated`);

  const finAfterSale = await req("/api/finance", {}, recCookie);
  const createdInvoice = finAfterSale.json.invoices.find((i) => i.invoice_number === saleRes.json.sale.invoice_number);
  const payRes = await req(
    "/api/finance",
    {
      method: "POST",
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        invoiceId: createdInvoice.id,
        amountKes: createdInvoice.amount_kes,
        method: "M-Pesa Paybill",
      }),
    },
    recCookie
  );
  assert(payRes.ok, `Recorded payment of KES ${createdInvoice.amount_kes}`);

  const dashAfter = await req("/api/dashboard?period=year", {}, adminCookie);
  assert(
    dashAfter.json.kpis.estimatedCarbonAvoidedKg.value > co2Before,
    `Environmental CO2e updated (${co2Before} -> ${dashAfter.json.kpis.estimatedCarbonAvoidedKg.value} kg)`
  );
  assert(
    dashAfter.json.kpis.totalRevenueKes.value > salesBefore,
    `Financial revenue updated (${salesBefore} -> ${dashAfter.json.kpis.totalRevenueKes.value} KES)`
  );

  console.log("\nALL END-TO-END LIFECYCLE ASSERTIONS PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
