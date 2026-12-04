import type { DatabaseSync } from "node:sqlite";
import { getDb, runInTransaction } from "./db";
import { hashPassword } from "./crypto";

function daysAgoISO(days: number, hour = 10): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour - 3, 15, 0, 0); // EAT = UTC+3
  return d.toISOString();
}

function daysAheadISO(days: number, hour = 9): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour - 3, 0, 0, 0);
  return d.toISOString();
}

export function ensureSeeded() {
  const db = getDb();
  const userCount = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  if (userCount.c > 0) {
    // Existing databases created before the Requests feature still get its sample data once
    seedSampleRequestsOnce();
    return;
  }

  runInTransaction((tx) => {
    // 1. Roles & Permissions
    const roles = [
      ["SUPER_ADMIN", "Super Administrator", "Full platform access across all operations, finances, users, and audit logs"],
      ["COLLECTION_AGENCY", "Waste Collection Agency", "Register waste collections, trucks, drivers, and view agency statistics"],
      ["RECYCLING_COMPANY", "Recycling Company", "Verify deliveries, manage inventory, sorting, shredding, cleaning, moulding, products, and company finance"],
      ["ENVIRONMENTAL_ORG", "Environmental Organization", "Monitor collection stats, recycling performance, carbon estimates, and community campaigns"],
      ["CUSTOMER", "Customer", "Browse recycled products, submit orders, track status, and download invoices"],
      ["VOLUNTEER", "Community Volunteer", "Register for clean-up events, record participation, and track contribution"],
    ];
    for (const r of roles) {
      tx.prepare("INSERT OR IGNORE INTO roles (code, name, description) VALUES (?, ?, ?)").run(...r);
    }

    const permissions = [
      ["*", "Full administrative permissions"],
      ["collections:read_own", "View own agency collections"],
      ["collections:create", "Register waste collections"],
      ["collections:verify", "Verify incoming waste deliveries"],
      ["inventory:manage", "Manage plastic inventory and stock adjustments"],
      ["production:manage", "Execute sorting, shredding, cleaning, moulding, and manufacturing"],
      ["finance:manage", "Manage revenue, invoices, payments, and expenses"],
      ["environmental:read", "View carbon impact and environmental analytics"],
    ];
    for (const p of permissions) {
      tx.prepare("INSERT OR IGNORE INTO permissions (code, description) VALUES (?, ?)").run(...p);
    }

    // 2. Organizations
    const orgs = [
      ["TWENDE GREEN Eco-Manufacturing Ltd", "RECYCLING_COMPANY", "CPR/2023/88412", "Nairobi", "Lunga Lunga Rd, Industrial Area, Nairobi", "+254 711 234 500", "operations@twendegreen.co.ke"],
      ["Nairobi Green Collectors SACCO", "COLLECTION_AGENCY", "SACCO/NRB/4419", "Nairobi", "Dandora Phase II, Nairobi", "+254 722 418 900", "dispatch@nairobigreencollectors.co.ke"],
      ["Mombasa Coastal Plastic Recovery", "COLLECTION_AGENCY", "CPR/2022/77105", "Mombasa", "Mtwapa Highway, Mombasa", "+254 733 612 300", "fleet@coastalrecovery.co.ke"],
      ["Kenya Circular Economy Alliance", "ENVIRONMENTAL_ORG", "NGO/OP.218/0991", "Nairobi", "Kilimani Ngong Rd, Nairobi", "+254 720 889 120", "impact@kcea.or.ke"],
      ["TWENDE GREEN Platform Governance", "PLATFORM", "SYS-001", "Nairobi", "Upper Hill, Nairobi", "+254 700 100 200", "admin@twendegreen.co.ke"],
    ];
    for (const o of orgs) {
      tx.prepare(
        "INSERT INTO organizations (name, org_type, registration_number, county, address, phone, email, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, 1)"
      ).run(...o);
    }

    // 3. Collection Agencies
    tx.prepare(
      "INSERT INTO collection_agencies (organization_id, name, license_number, contact_person, phone, email, county, service_zone, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)"
    ).run(2, "Nairobi Green Collectors SACCO", "NEMA/WM/0412/2026", "David Ochieng", "+254 722 418 900", "agency@twendegreen.co.ke", "Nairobi", "Eastlands, Industrial Area & CBD");

    tx.prepare(
      "INSERT INTO collection_agencies (organization_id, name, license_number, contact_person, phone, email, county, service_zone, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)"
    ).run(3, "Mombasa Coastal Plastic Recovery", "NEMA/WM/0891/2026", "Halima Hassan", "+254 733 612 300", "halima@coastalrecovery.co.ke", "Mombasa", "Mtwapa, Nyali & Likoni");

    // 4. Drivers & Trucks
    const drivers = [
      [1, "Samuel Mwangi", "ID-28491022", "DL-KE-88412", "+254 712 330 110"],
      [1, "Josephat Mutua", "ID-30119481", "DL-KE-91204", "+254 723 551 890"],
      [1, "Mercy Chebet", "ID-33910284", "DL-KE-77319", "+254 715 992 401"],
      [2, "Ali Bakari", "ID-27651903", "DL-KE-65018", "+254 734 118 220"],
      [2, "Faith Wambui", "ID-31884201", "DL-KE-99210", "+254 728 441 776"],
    ];
    for (const d of drivers) {
      tx.prepare(
        "INSERT INTO drivers (agency_id, full_name, national_id_or_ref, license_number, phone, is_sample) VALUES (?, ?, ?, ?, ?, 1)"
      ).run(...d);
    }

    const trucks = [
      [1, "KDK 412M", 1, 4500, "ACTIVE", daysAgoISO(0, 9), -1.3095, 36.8548, "GPS-KE-412M"],
      [1, "KDL 889Q", 2, 5000, "ACTIVE", daysAgoISO(1, 14), -1.2485, 36.8986, "GPS-KE-889Q"],
      [1, "KDJ 204P", 3, 3500, "ACTIVE", daysAgoISO(2, 11), -1.3127, 36.7885, "GPS-KE-204P"],
      [2, "KDM 517R", 4, 6000, "ACTIVE", daysAgoISO(3, 15), -3.9495, 39.7445, "GPS-KE-517R"],
      [2, "KCN 903G", 5, 3000, "MAINTENANCE", daysAgoISO(9, 12), -3.961, 39.721, "GPS-KE-903G"],
    ];
    for (const t of trucks) {
      tx.prepare(
        "INSERT INTO trucks (agency_id, registration_number, driver_id, capacity_kg, operational_status, last_collection_at, latitude, longitude, gps_device_id, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)"
      ).run(...t);
    }

    // 5. Locations & Suppliers
    const locations = [
      ["Dandora Recovery Hub", "Nairobi", "Dandora Phase II", "Sorting Hub", -1.2485, 36.8986],
      ["Industrial Area Lunga Lunga Plant", "Nairobi", "Makadara", "Manufacturing Plant", -1.3095, 36.8548],
      ["Kibera Eco Collection Point", "Nairobi", "Kibera", "Community Point", -1.3127, 36.7885],
      ["Westlands Commercial Drop-off", "Nairobi", "Westlands", "Commercial Hub", -1.2673, 36.8111],
      ["Mtwapa Sorting Yard", "Mombasa", "Mtwapa", "Coastal Hub", -3.9495, 39.7445],
      ["Kisumu Lakeside Hub", "Kisumu", "Kondele", "Regional Hub", -0.0917, 34.768],
      ["Nakuru Industrial Depot", "Nakuru", "Industrial Area", "Regional Hub", -0.3031, 36.08],
    ];
    for (const loc of locations) {
      tx.prepare(
        "INSERT INTO collection_locations (name, county, ward_or_area, location_type, latitude, longitude, is_sample) VALUES (?, ?, ?, ?, ?, ?, 1)"
      ).run(...loc);
    }

    const suppliers = [
      ["Westlands Hospitality Group", "Businesses", "+254 720 112 334", "supply@westlandshospitality.co.ke", 4, "Waiyaki Way, Nairobi"],
      ["Kibera Youth Green Initiative", "Community Cooperative", "+254 714 883 210", "kiberayouth@eco.ke", 3, "Kibera Drive, Nairobi"],
      ["Dandora Waste Pickers Association", "Collection Collective", "+254 725 901 442", "dandora@pickers.ke", 1, "Dandora Phase II"],
      ["Sarit Retail & Bottlers", "Businesses", "+254 733 210 998", "ops@saritretail.co.ke", 4, "Karuna Rd, Westlands"],
      ["Mtwapa Beachfront Resorts", "Hotels", "+254 711 540 221", "sustainability@mtwaparesorts.co.ke", 5, "Mtwapa Creek"],
      ["St. Mary's Secondary School", "Institutions", "+254 722 619 304", "admin@stmarys.sc.ke", 2, "Makadara, Nairobi"],
    ];
    for (const s of suppliers) {
      tx.prepare(
        "INSERT INTO suppliers (name, supplier_type, phone, email, location_id, address, is_sample) VALUES (?, ?, ?, ?, ?, ?, 1)"
      ).run(...s);
    }

    // 6. Plastic Categories
    const categories = [
      ["HDPE", "High-Density Polyethylene (HDPE)", 1, "Primary rigid plastic feedstock (jerrycans, crates, milk bottles)", 1.8, 35],
      ["PET", "Polyethylene Terephthalate (PET)", 1, "Beverage bottles and clear packaging containers", 2.1, 30],
      ["HDB", "HDB Plastic Grade (Configurable)", 1, "Retained as a configurable category pending confirmation of intended material classification", 1.5, 25],
      ["OTHER_RECYCLABLE", "Other Recyclable Plastics (PP/LDPE)", 1, "Polypropylene caps, woven sacks, and clean LDPE film", 1.4, 22],
      ["NON_RECYCLABLE", "Non-Recyclable & Contaminated Waste", 0, "Multi-layer laminates and contaminated rejects routed for controlled disposal", 0.0, 0],
    ];
    for (const c of categories) {
      tx.prepare(
        "INSERT INTO plastic_categories (code, name, recyclable, configurable_note, emission_factor_kg_co2_per_kg, valuation_kes_per_kg) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(...c);
    }

    // 7. Customers & Volunteers (before Users so user FKs align)
    const customers = [
      ["CUST-001", "Rift Valley Eco Academy", "Sarah Achieng", "+254 722 890 112", "customer@twendegreen.co.ke", "Nakuru Town East", "Schools", 145000, 29000, daysAgoISO(90)],
      ["CUST-002", "Serena Mara Eco Lodge", "James Kiptoo", "+254 733 780 450", "procurement@maraecolodge.co.ke", "Narok / Westlands Office", "Hotels", 285000, 0, daysAgoISO(75)],
      ["CUST-003", "Nairobi County Parks Dept", "Evelyn Wanjiru", "+254 711 450 880", "parks@nairobi.go.ke", "City Hall Way, Nairobi", "Institutions", 427500, 85500, daysAgoISO(60)],
      ["CUST-004", "GreenSpace Builders Ltd", "Michael Omondi", "+254 724 312 670", "orders@greenspace.co.ke", "Mombasa Rd, Nairobi", "Businesses", 192000, 0, daysAgoISO(45)],
      ["CUST-005", "Karen Residence Association", "Beatrice Njeri", "+254 720 665 119", "chair@karenresidents.org", "Karen, Nairobi", "Homes", 54400, 0, daysAgoISO(20)],
    ];
    for (const cust of customers) {
      tx.prepare(
        "INSERT INTO customers (customer_code, name, contact_person, phone, email, physical_location, category, total_purchases_kes, outstanding_balance_kes, registration_date, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)"
      ).run(...cust);
    }

    const volunteers = [
      ["Brian Kiprop", "+254 718 220 945", "volunteer@twendegreen.co.ke", "Nairobi", "Community mobilization & waste sorting", 4, 340],
      ["Amina Mohamed", "+254 721 670 312", "amina.m@volunteer.ke", "Mombasa", "Beach clean-up & plastic auditing", 3, 285],
      ["Kevin Otieno", "+254 710 543 998", "kevin.o@volunteer.ke", "Kisumu", "School eco-clubs & awareness", 2, 190],
      ["Esther Muthoni", "+254 729 441 802", "esther.m@volunteer.ke", "Nairobi", "Riverbank clean-ups", 3, 215],
    ];
    for (const v of volunteers) {
      tx.prepare(
        "INSERT INTO volunteers (full_name, phone, email, county, skills_or_interest, total_events_attended, total_waste_collected_kg, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, 1)"
      ).run(...v);
    }

    // 8. Demo Users (password for all sample accounts: Twende@2026)
    const demoPassHash = hashPassword("Twende@2026");
    const users = [
      ["admin@twendegreen.co.ke", demoPassHash, "Wanjiku Kamau", "+254 700 100 200", "SUPER_ADMIN", 5, null, null, null],
      ["agency@twendegreen.co.ke", demoPassHash, "David Ochieng", "+254 722 418 900", "COLLECTION_AGENCY", 2, 1, null, null],
      ["recycling@twendegreen.co.ke", demoPassHash, "Grace Muthoni", "+254 711 234 500", "RECYCLING_COMPANY", 1, null, null, null],
      ["environment@twendegreen.co.ke", demoPassHash, "Dr. Peter Njoroge", "+254 720 889 120", "ENVIRONMENTAL_ORG", 4, null, null, null],
      ["customer@twendegreen.co.ke", demoPassHash, "Sarah Achieng", "+254 722 890 112", "CUSTOMER", null, null, 1, null],
      ["volunteer@twendegreen.co.ke", demoPassHash, "Brian Kiprop", "+254 718 220 945", "VOLUNTEER", null, null, null, 1],
    ];
    for (const u of users) {
      tx.prepare(
        "INSERT INTO users (email, password_hash, full_name, phone, role_code, organization_id, agency_id, customer_id, volunteer_id, status, is_sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1)"
      ).run(...u);
    }

    // 9. Collection Transactions (spanning past 180 days, this month, this week, and today!)
    // Verified collections directly build inventory_received!
    const collections: Array<[string, string, number, number, number, string, string, number, string, number, string, string, number, number, number, string, string]> = [
      ["COL-20260610-A101", daysAgoISO(170, 9), 1, 1, 1, "Samuel Mwangi", "ID-28491022", 1, "Dandora Recovery Hub", 3, "Dandora Waste Pickers Association", "HDPE", 3200, 400, 2800, "Grace Muthoni", "VERIFIED"],
      ["COL-20260714-B102", daysAgoISO(140, 11), 1, 2, 2, "Josephat Mutua", "ID-30119481", 4, "Westlands Commercial Drop-off", 1, "Westlands Hospitality Group", "PET", 2650, 350, 2300, "Grace Muthoni", "VERIFIED"],
      ["COL-20260818-C103", daysAgoISO(105, 10), 2, 4, 4, "Ali Bakari", "ID-27651903", 5, "Mtwapa Sorting Yard", 5, "Mtwapa Beachfront Resorts", "HDPE", 3900, 450, 3450, "Grace Muthoni", "VERIFIED"],
      ["COL-20260912-D104", daysAgoISO(82, 13), 1, 3, 3, "Mercy Chebet", "ID-33910284", 3, "Kibera Eco Collection Point", 2, "Kibera Youth Green Initiative", "HDB", 2100, 300, 1800, "Grace Muthoni", "VERIFIED"],
      ["COL-20261005-E105", daysAgoISO(58, 9), 1, 1, 1, "Samuel Mwangi", "ID-28491022", 4, "Westlands Commercial Drop-off", 4, "Sarit Retail & Bottlers", "PET", 3150, 350, 2800, "Grace Muthoni", "VERIFIED"],
      ["COL-20261024-F106", daysAgoISO(40, 15), 2, 4, 4, "Ali Bakari", "ID-27651903", 5, "Mtwapa Sorting Yard", 5, "Mtwapa Beachfront Resorts", "OTHER_RECYCLABLE", 1950, 300, 1650, "Grace Muthoni", "VERIFIED"],
      ["COL-20261103-G107", daysAgoISO(30, 10), 1, 2, 2, "Josephat Mutua", "ID-30119481", 1, "Dandora Recovery Hub", 3, "Dandora Waste Pickers Association", "NON_RECYCLABLE", 980, 180, 800, "Grace Muthoni", "VERIFIED"],
      ["COL-20261112-H108", daysAgoISO(21, 11), 1, 1, 1, "Samuel Mwangi", "ID-28491022", 2, "Industrial Area Lunga Lunga Plant", 6, "St. Mary's Secondary School", "HDPE", 2750, 350, 2400, "Grace Muthoni", "VERIFIED"],
      ["COL-20261119-J109", daysAgoISO(14, 14), 2, 4, 4, "Ali Bakari", "ID-27651903", 5, "Mtwapa Sorting Yard", 5, "Mtwapa Beachfront Resorts", "PET", 2500, 350, 2150, "Grace Muthoni", "VERIFIED"],
      ["COL-20261125-K110", daysAgoISO(8, 9), 1, 3, 3, "Mercy Chebet", "ID-33910284", 3, "Kibera Eco Collection Point", 2, "Kibera Youth Green Initiative", "HDB", 1850, 250, 1600, "Grace Muthoni", "VERIFIED"],
      ["COL-20261129-L111", daysAgoISO(4, 12), 1, 2, 2, "Josephat Mutua", "ID-30119481", 4, "Westlands Commercial Drop-off", 1, "Westlands Hospitality Group", "HDPE", 2400, 350, 2050, "Grace Muthoni", "VERIFIED"],
      ["COL-20261201-M112", daysAgoISO(2, 10), 1, 1, 1, "Samuel Mwangi", "ID-28491022", 1, "Dandora Recovery Hub", 3, "Dandora Waste Pickers Association", "OTHER_RECYCLABLE", 1600, 250, 1350, "Grace Muthoni", "VERIFIED"],
      ["COL-20261202-N113", daysAgoISO(1, 15), 2, 4, 4, "Ali Bakari", "ID-27651903", 6, "Kisumu Lakeside Hub", 4, "Sarit Retail & Bottlers", "PET", 2200, 300, 1900, "Grace Muthoni", "VERIFIED"],
      ["COL-20261203-P114", daysAgoISO(0, 8), 1, 1, 1, "Samuel Mwangi", "ID-28491022", 2, "Industrial Area Lunga Lunga Plant", 6, "St. Mary's Secondary School", "HDPE", 1550, 250, 1300, "Grace Muthoni", "VERIFIED"],
      // Two pending collections for live verification testing
      ["COL-20261204-Q115", daysAgoISO(0, 11), 1, 2, 2, "Josephat Mutua", "ID-30119481", 4, "Westlands Commercial Drop-off", 1, "Westlands Hospitality Group", "HDPE", 1420, 220, 1200, "Grace Muthoni", "PENDING_VERIFICATION"],
      ["COL-20261204-R116", daysAgoISO(0, 12), 2, 4, 4, "Ali Bakari", "ID-27651903", 5, "Mtwapa Sorting Yard", 5, "Mtwapa Beachfront Resorts", "PET", 1180, 230, 950, "Grace Muthoni", "PENDING_VERIFICATION"],
    ];

    for (const c of collections) {
      tx.prepare(
        `INSERT INTO collection_transactions
         (transaction_ref, collection_datetime, agency_id, truck_id, driver_id, driver_name, driver_ref,
          location_id, location_name, supplier_id, supplier_name, plastic_category_code,
          gross_weight_kg, tare_weight_kg, net_weight_kg, unit, notes, receiving_officer,
          status, verified_by, verified_at, iot_scale_id, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'kg', ?, ?, ?, ?, ?, 'WB-NRB-01', 1, 2)`
      ).run(
        c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], c[11],
        c[12], c[13], c[14],
        "Sample collection load weighed at Industrial Area digital weighbridge",
        c[15], c[16],
        c[16] === "VERIFIED" ? 3 : null,
        c[16] === "VERIFIED" ? c[1] : null
      );
    }

    // 10. Reconciled Inventory & Transactions
    // Sum verified collections by category:
    // HDPE: 2800 + 3450 + 2400 + 2050 + 1300 = 12,000 kg; issued = 7,200 kg -> current = 4,800 kg
    // PET: 2300 + 2800 + 2150 + 1900 = 9,150 kg; issued = 5,500 kg -> current = 3,650 kg
    // HDB: 1800 + 1600 = 3,400 kg; issued = 1,800 kg -> current = 1,600 kg
    // OTHER_RECYCLABLE: 1650 + 1350 = 3,000 kg; issued = 1,200 kg -> current = 1,800 kg
    // NON_RECYCLABLE: 800 kg; issued = 380 kg (disposed) -> current = 420 kg
    const invRows: Array<[string, number, number, number, number, number, string, number]> = [
      ["HDPE", 0, 12000, 7200, 4800, 1000, "Warehouse A - Bay 1 (HDPE)", 35],
      ["PET", 0, 9150, 5500, 3650, 1000, "Warehouse A - Bay 2 (PET)", 30],
      ["HDB", 0, 3400, 1800, 1600, 500, "Warehouse B - Bay 1 (Configurable HDB)", 25],
      ["OTHER_RECYCLABLE", 0, 3000, 1200, 1800, 500, "Warehouse B - Bay 2 (PP/LDPE)", 22],
      ["NON_RECYCLABLE", 0, 800, 380, 420, 200, "Containment & Disposal Yard C", 0],
    ];
    for (const inv of invRows) {
      tx.prepare(
        `INSERT INTO inventory
         (plastic_category_code, opening_stock_kg, stock_received_kg, stock_issued_kg, current_stock_kg, low_stock_threshold_kg, storage_location, unit_value_kes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...inv);
    }

    // Inventory audit transactions
    const invTxs: Array<[string, string, string, number, number, number, string, string, string, string, string]> = [
      ["INV-REC-001", "HDPE", "RECEIVE", 12000, 0, 12000, "Verified Collection Deliveries", "Nairobi & Mombasa Agencies", "COL-AGG-HDPE", "Warehouse A - Bay 1", daysAgoISO(10)],
      ["INV-ISS-001", "HDPE", "ISSUE", 0, 4200, 7800, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261015-HD01", "Processing Line 1", daysAgoISO(45)],
      ["INV-ISS-002", "HDPE", "ISSUE", 0, 3000, 4800, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261120-HD02", "Processing Line 1", daysAgoISO(12)],
      ["INV-REC-002", "PET", "RECEIVE", 9150, 0, 9150, "Verified Collection Deliveries", "Nairobi & Mombasa Agencies", "COL-AGG-PET", "Warehouse A - Bay 2", daysAgoISO(5)],
      ["INV-ISS-003", "PET", "ISSUE", 0, 3500, 5650, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261028-PT01", "Processing Line 2", daysAgoISO(32)],
      ["INV-ISS-004", "PET", "ISSUE", 0, 2000, 3650, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261128-PT02", "Processing Line 2", daysAgoISO(5)],
      ["INV-REC-003", "HDB", "RECEIVE", 3400, 0, 3400, "Verified Collection Deliveries", "Nairobi Green Collectors SACCO", "COL-AGG-HDB", "Warehouse B - Bay 1", daysAgoISO(8)],
      ["INV-ISS-005", "HDB", "ISSUE", 0, 1800, 1600, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261110-HB01", "Processing Line 1", daysAgoISO(18)],
      ["INV-REC-004", "OTHER_RECYCLABLE", "RECEIVE", 3000, 0, 3000, "Verified Collection Deliveries", "Mombasa & Nairobi Agencies", "COL-AGG-OTH", "Warehouse B - Bay 2", daysAgoISO(2)],
      ["INV-ISS-006", "OTHER_RECYCLABLE", "ISSUE", 0, 1200, 1800, "Internal Production", "TWENDE GREEN Plant", "BATCH-20261201-OT01", "Processing Line 2", daysAgoISO(3)],
      ["INV-REC-005", "NON_RECYCLABLE", "RECEIVE", 800, 0, 800, "Dandora Recovery Hub", "Nairobi Green Collectors SACCO", "COL-20261103-G107", "Disposal Yard C", daysAgoISO(30)],
      ["INV-LOSS-001", "NON_RECYCLABLE", "LOSS", 0, 380, 420, "Licensed Disposal Partner", "NEMA Controlled Transfer", "DISP-2026-01", "Disposal Yard C", daysAgoISO(15)],
    ];
    for (const it of invTxs) {
      tx.prepare(
        `INSERT INTO inventory_transactions
         (transaction_ref, plastic_category_code, tx_type, quantity_received_kg, quantity_issued_kg, balance_after_kg, supplier_name, agency_name, batch_ref, storage_location, processing_status, responsible_employee, tx_datetime, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', 'Grace Muthoni', ?, 1, 3)`
      ).run(...it);
    }

    // 11. Recycling Batches & Stage Records
    // Batch 1: Completed (HDPE 4200 kg -> 140 recycled boards)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, completed_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261015-HD01", "HDPE", "COL-20260610-A101", 4200, "COMPLETED", "COMPLETED", "Grace Muthoni", daysAgoISO(45), daysAgoISO(39));

    tx.prepare(
      `INSERT INTO sorting_records (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, notes, created_by)
       VALUES (1, 4200, 4200, 4050, 150, 'Rose Atieno', ?, 'Removed metal caps & labels', 3)`
    ).run(daysAgoISO(44));
    tx.prepare(
      `INSERT INTO shredding_records (batch_id, input_weight_kg, shredded_weight_kg, material_loss_kg, machine_id, operator_name, duration_minutes, shredding_date, notes, created_by)
       VALUES (1, 4050, 3980, 70, 'SHR-NRB-01', 'Peter Kariuki', 240, ?, '12mm flake screen output', 3)`
    ).run(daysAgoISO(43));
    tx.prepare(
      `INSERT INTO cleaning_records (batch_id, weight_before_kg, weight_after_kg, water_consumption_liters, duration_minutes, rejected_contaminated_kg, cleaning_date, notes, created_by)
       VALUES (1, 3980, 3890, 1450, 180, 90, ?, 'Closed-loop wash & thermal drying', 3)`
    ).run(daysAgoISO(41));
    tx.prepare(
      `INSERT INTO moulding_records (batch_id, material_input_kg, machine_id, operator_name, duration_minutes, energy_kwh, boards_produced, board_dimensions, thickness_mm, final_board_weight_kg, production_batch_number, moulding_date, notes, created_by)
       VALUES (1, 3890, 'PM-HYD-01', 'Dennis Kipkemoi', 360, 410, 140, '2400mm x 1200mm', 18, 27.5, 'BRD-20261021-01', ?, 'High-density structural grade boards', 3)`
    ).run(daysAgoISO(39));

    // Batch 2: Completed (PET 3500 kg -> 115 boards)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, completed_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261028-PT01", "PET", "COL-20260714-B102", 3500, "COMPLETED", "COMPLETED", "Grace Muthoni", daysAgoISO(32), daysAgoISO(26));
    tx.prepare(
      `INSERT INTO sorting_records (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, notes, created_by)
       VALUES (2, 3500, 3500, 3360, 140, 'Rose Atieno', ?, 'Color separated clear & blue PET', 3)`
    ).run(daysAgoISO(31));
    tx.prepare(
      `INSERT INTO shredding_records (batch_id, input_weight_kg, shredded_weight_kg, material_loss_kg, machine_id, operator_name, duration_minutes, shredding_date, notes, created_by)
       VALUES (2, 3360, 3300, 60, 'SHR-NRB-02', 'Peter Kariuki', 210, ?, 'Granulator 10mm output', 3)`
    ).run(daysAgoISO(29));
    tx.prepare(
      `INSERT INTO cleaning_records (batch_id, weight_before_kg, weight_after_kg, water_consumption_liters, duration_minutes, rejected_contaminated_kg, cleaning_date, notes, created_by)
       VALUES (2, 3300, 3220, 1200, 150, 80, ?, 'Hot caustic wash cycle', 3)`
    ).run(daysAgoISO(28));
    tx.prepare(
      `INSERT INTO moulding_records (batch_id, material_input_kg, machine_id, operator_name, duration_minutes, energy_kwh, boards_produced, board_dimensions, thickness_mm, final_board_weight_kg, production_batch_number, moulding_date, notes, created_by)
       VALUES (2, 3220, 'PM-HYD-02', 'Dennis Kipkemoi', 320, 385, 115, '2400mm x 1200mm', 18, 27.8, 'BRD-20261102-02', ?, 'Composite PET-blended panels', 3)`
    ).run(daysAgoISO(26));

    // Batch 3: Completed (HDB 1800 kg -> 60 boards)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, completed_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261110-HB01", "HDB", "COL-20260912-D104", 1800, "COMPLETED", "COMPLETED", "Grace Muthoni", daysAgoISO(18), daysAgoISO(13));
    tx.prepare(
      `INSERT INTO sorting_records (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, created_by)
       VALUES (3, 1800, 1800, 1720, 80, 'Rose Atieno', ?, 3)`
    ).run(daysAgoISO(17));
    tx.prepare(
      `INSERT INTO shredding_records (batch_id, input_weight_kg, shredded_weight_kg, material_loss_kg, machine_id, operator_name, duration_minutes, shredding_date, created_by)
       VALUES (3, 1720, 1685, 35, 'SHR-NRB-01', 'Peter Kariuki', 140, ?, 3)`
    ).run(daysAgoISO(16));
    tx.prepare(
      `INSERT INTO cleaning_records (batch_id, weight_before_kg, weight_after_kg, water_consumption_liters, duration_minutes, rejected_contaminated_kg, cleaning_date, created_by)
       VALUES (3, 1685, 1640, 720, 110, 45, ?, 3)`
    ).run(daysAgoISO(15));
    tx.prepare(
      `INSERT INTO moulding_records (batch_id, material_input_kg, machine_id, operator_name, duration_minutes, energy_kwh, boards_produced, board_dimensions, thickness_mm, final_board_weight_kg, production_batch_number, moulding_date, created_by)
       VALUES (3, 1640, 'PM-HYD-01', 'Dennis Kipkemoi', 210, 240, 60, '2400mm x 1200mm', 18, 27.0, 'BRD-20261115-03', ?, 3)`
    ).run(daysAgoISO(13));

    // Batch 4: In PRESS_MOULDING stage (HDPE 3000 kg -> already sorted, shredded, cleaned!)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261120-HD02", "HDPE", "COL-20261112-H108", 3000, "PRESS_MOULDING", "IN_PROGRESS", "Grace Muthoni", daysAgoISO(12));
    tx.prepare(
      `INSERT INTO sorting_records (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, created_by)
       VALUES (4, 3000, 3000, 2890, 110, 'Rose Atieno', ?, 3)`
    ).run(daysAgoISO(11));
    tx.prepare(
      `INSERT INTO shredding_records (batch_id, input_weight_kg, shredded_weight_kg, material_loss_kg, machine_id, operator_name, duration_minutes, shredding_date, created_by)
       VALUES (4, 2890, 2840, 50, 'SHR-NRB-01', 'Peter Kariuki', 195, ?, 3)`
    ).run(daysAgoISO(10));
    tx.prepare(
      `INSERT INTO cleaning_records (batch_id, weight_before_kg, weight_after_kg, water_consumption_liters, duration_minutes, rejected_contaminated_kg, cleaning_date, created_by)
       VALUES (4, 2840, 2780, 1050, 145, 60, ?, 3)`
    ).run(daysAgoISO(9));

    // Batch 5: In SHREDDING stage (PET 2000 kg -> sorted, waiting for shredding)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261128-PT02", "PET", "COL-20261119-J109", 2000, "SHREDDING", "IN_PROGRESS", "Grace Muthoni", daysAgoISO(5));
    tx.prepare(
      `INSERT INTO sorting_records (batch_id, quantity_received_kg, quantity_sorted_kg, quantity_accepted_kg, quantity_rejected_kg, sorting_employee, sorting_date, created_by)
       VALUES (5, 2000, 2000, 1910, 90, 'Rose Atieno', ?, 3)`
    ).run(daysAgoISO(4));

    // Batch 6: In SORTING stage (OTHER_RECYCLABLE 1200 kg -> waiting for sorting)
    tx.prepare(
      `INSERT INTO recycling_batches (batch_number, plastic_category_code, source_collection_ref, received_weight_kg, current_stage, status, receiving_officer, received_at, is_sample, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
    ).run("BATCH-20261201-OT01", "OTHER_RECYCLABLE", "COL-20261201-M112", 1200, "SORTING", "IN_PROGRESS", "Grace Muthoni", daysAgoISO(3));

    // 12. Recycled Boards Inventory (Total produced: 140 + 115 + 60 = 315; consumed in furniture = 165 -> available = 150)
    tx.prepare(
      `INSERT INTO recycled_boards (production_batch_number, plastic_category_code, dimensions, thickness_mm, weight_per_board_kg, quantity_produced, quantity_available, unit_cost_kes, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run("BRD-20261021-01", "HDPE", "2400mm x 1200mm", 18, 27.5, 140, 55, 1650);
    tx.prepare(
      `INSERT INTO recycled_boards (production_batch_number, plastic_category_code, dimensions, thickness_mm, weight_per_board_kg, quantity_produced, quantity_available, unit_cost_kes, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run("BRD-20261102-02", "PET", "2400mm x 1200mm", 18, 27.8, 115, 50, 1600);
    tx.prepare(
      `INSERT INTO recycled_boards (production_batch_number, plastic_category_code, dimensions, thickness_mm, weight_per_board_kg, quantity_produced, quantity_available, unit_cost_kes, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run("BRD-20261115-03", "HDB", "2400mm x 1200mm", 18, 27.0, 60, 45, 1550);

    // 13. Finished Products & Production Orders
    const products: Array<[string, string, string, string, number, string, number, number, number, number, string, string]> = [
      ["PROD-TBL-01", "Eco-Desk School Table (2-Seater)", "Tables", "Weatherproof school desk crafted from 100% recycled HDPE plastic lumber with steel frame.", 2, "2 Recycled HDPE Boards + Powder-coated Steel Frame", 7200, 14500, 40, 22, daysAgoISO(24), "PASSED"],
      ["PROD-CHR-01", "Twende Ergonomic Outdoor Chair", "Chairs", "Durable UV-stabilized recycled plastic chair built for schools, cafes, and gardens.", 1, "1 Recycled HDPE/PET Board + Stainless Fasteners", 3100, 6800, 75, 48, daysAgoISO(20), "PASSED"],
      ["PROD-FRN-01", "Nairobi Park Recycled Bench (4-Seater)", "Furniture", "Heavy-duty public park bench made from 4 moulded recycled boards. Zero rot or termites.", 4, "4 Recycled Plastic Lumber Boards", 13800, 28500, 25, 10, daysAgoISO(16), "PASSED"],
      ["PROD-TBL-02", "Modular Eco-Cafeteria Table Set", "Tables", "6-seater dining & conference table fabricated from recycled PET/HDPE composite panels.", 5, "5 Recycled Boards + Steel Underframe", 21500, 42000, 12, 8, daysAgoISO(12), "PASSED"],
      ["PROD-OTH-01", "Eco-Planter & Dual Sorting Bin", "Other", "Community & office dual-stream recycling bin built from recycled HDB boards.", 2, "2 Recycled HDB Boards + Hinged Lid", 4100, 8400, 30, 21, daysAgoISO(10), "PASSED"],
    ];
    for (const pr of products) {
      tx.prepare(
        `INSERT INTO products
         (product_code, name, category, description, boards_per_unit, materials_consumed_desc, production_cost_kes, selling_price_kes, quantity_manufactured, quantity_available, manufacturing_date, quality_inspection_status, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(...pr);
    }

    const prodOrders: Array<[string, number, number, number, number, number, number, number, number, string, string]> = [
      ["PO-20261110-01", 1, 1, 80, 42, 40, 2, 18.5, 288000, daysAgoISO(24), "Grace Muthoni"],
      ["PO-20261114-02", 2, 2, 65, 78, 75, 3, 21.0, 232500, daysAgoISO(20), "Grace Muthoni"],
      ["PO-20261118-03", 3, 1, 20, 26, 25, 1, 12.0, 345000, daysAgoISO(16), "Grace Muthoni"],
    ];
    for (const po of prodOrders) {
      tx.prepare(
        `INSERT INTO production_orders
         (order_ref, product_id, board_batch_id, boards_consumed, quantity_targeted, quantity_passed, quantity_rejected, production_loss_kg, production_cost_total_kes, quality_status, manufacturing_date, supervisor, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PASSED', ?, ?, 1, 3)`
      ).run(...po);
    }

    // 14. Sales, Invoices, Payments, Expenses
    const salesData: Array<[string, number, number, number, number, number, string, string]> = [
      ["SALE-20261028-01", 1, 1, 10, 14500, 145000, "DELIVERED", daysAgoISO(22)],
      ["SALE-20261105-02", 2, 3, 10, 28500, 285000, "DELIVERED", daysAgoISO(18)],
      ["SALE-20261112-03", 3, 3, 15, 28500, 427500, "CONFIRMED", daysAgoISO(12)],
      ["SALE-20261120-04", 4, 2, 24, 6800, 163200, "DELIVERED", daysAgoISO(7)],
      ["SALE-20261128-05", 5, 1, 2, 14500, 29000, "CONFIRMED", daysAgoISO(3)],
      ["SALE-20261202-06", 1, 4, 4, 42000, 168000, "PROCESSING", daysAgoISO(1)],
    ];
    for (let i = 0; i < salesData.length; i++) {
      const s = salesData[i];
      tx.prepare(
        `INSERT INTO sales (sale_ref, customer_id, product_id, quantity, unit_price_kes, total_amount_kes, order_status, sale_date, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 3)`
      ).run(...s);
      const saleId = i + 1;
      const paid = i === 0 ? 116000 : i === 2 ? 342000 : i === 5 ? 0 : s[5];
      const balance = s[5] - paid;
      const invStatus = balance === 0 ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";
      tx.prepare(
        `INSERT INTO invoices (invoice_number, sale_id, customer_id, amount_kes, paid_kes, balance_kes, status, issued_date, due_date, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(`INV-2026-${String(1001 + i)}`, saleId, s[1], s[5], paid, balance, invStatus, s[7], daysAheadISO(14));

      if (paid > 0) {
        tx.prepare(
          `INSERT INTO payments (payment_ref, invoice_id, customer_id, payment_type, category, amount_kes, method, payment_date, responsible_user, is_sample, created_by)
           VALUES (?, ?, ?, 'CUSTOMER_PAYMENT', 'Product sales', ?, 'M-Pesa Paybill', ?, 'Grace Muthoni', 1, 3)`
        ).run(`PAY-2026-${String(501 + i)}`, saleId, s[1], paid, s[7]);
      }
    }

    // Additional recycling service revenue
    tx.prepare(
      `INSERT INTO payments (payment_ref, payment_type, category, amount_kes, method, payment_date, responsible_user, notes, is_sample, created_by)
       VALUES ('PAY-2026-601', 'RECYCLING_SERVICE', 'Recycling services', 95000, 'Bank EFT', ?, 'Grace Muthoni', 'EPR compliance sorting fee - Sarit Retail', 1, 3)`
    ).run(daysAgoISO(10));

    // Expenses
    const expenses: Array<[string, string, string, number, string, string]> = [
      ["EXP-2026-001", "Truck fuel", "Monthly diesel allocation for Nairobi collection fleet (KDK 412M, KDL 889Q, KDJ 204P)", 92400, "TotalEnergies Kenya", daysAgoISO(25)],
      ["EXP-2026-002", "Employee salaries", "November plant & collection operations payroll", 315000, "Twende Green Staff Payroll", daysAgoISO(15)],
      ["EXP-2026-003", "Electricity", "Kenya Power industrial 3-phase tariff for shredders & press moulding", 68500, "Kenya Power (KPLC)", daysAgoISO(14)],
      ["EXP-2026-004", "Machine maintenance", "Hydraulic seal replacement & shredder blade sharpening", 44200, "Industrial Millwrights Ltd", daysAgoISO(11)],
      ["EXP-2026-005", "Water", "Nairobi Water closed-loop wash tank top-up", 14800, "Nairobi City Water", daysAgoISO(9)],
      ["EXP-2026-006", "Raw materials", "Supplier payouts to Dandora & Kibera waste pickers", 112000, "Community Collector Payouts", daysAgoISO(6)],
      ["EXP-2026-007", "Administrative expenses", "NEMA annual compliance permit & safety PPE kits", 36000, "NEMA / Safety Gear KE", daysAgoISO(3)],
    ];
    for (const ex of expenses) {
      tx.prepare(
        `INSERT INTO expenses (expense_ref, category, description, amount_kes, payee, expense_date, responsible_user, status, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'Wanjiku Kamau', 'APPROVED', 1, 1)`
      ).run(...ex);
    }

    // 15. Partners
    const partners = [
      ["NEMA Kenya", "Government agencies", "Eng. Alice Mwai", "+254 20 2183718", "compliance@nema.go.ke", "Nairobi", "Regulatory oversight, EPR accreditation & landfill diversion verification", "ACTIVE", 96, 8],
      ["Kenya Circular Economy Alliance", "Environmental organizations", "Dr. Peter Njoroge", "+254 720 889 120", "impact@kcea.or.ke", "Nairobi", "Carbon accounting audits & county policy advocacy", "ACTIVE", 94, 12],
      ["Nairobi County Environment Dept", "Government agencies", "Director John Ndirangu", "+254 722 100 340", "env@nairobi.go.ke", "Nairobi", "Dandora transfer station access & public park furniture procurement", "ACTIVE", 91, 6],
      ["Safaricom Green Fund", "Sponsors", "claire.otieno@safaricom.co.ke", "+254 722 000 123", "greenfund@safaricom.co.ke", "Nairobi", "Sponsored 2 hydraulic press-moulding units & community clean-ups", "ACTIVE", 98, 5],
      ["Kibera Youth Eco-Warriors", "Community organizations", "Brian Kiprop", "+254 718 220 945", "kibera@ecowarriors.ke", "Nairobi", "Grassroots plastic sorting & river clean-up mobilization", "ACTIVE", 95, 14],
    ];
    for (const pt of partners) {
      tx.prepare(
        `INSERT INTO partners (name, partner_type, contact_person, phone, email, county, contribution_summary, agreement_status, performance_score, activities_count, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(...pt);
    }

    // 16. Employees
    const employees = [
      ["EMP-001", "Wanjiku Kamau", "Executive & Admin", "Operations Director", "+254 700 100 200", "admin@twendegreen.co.ke", 110000, daysAgoISO(360)],
      ["EMP-002", "Grace Muthoni", "Recycling Operations", "Plant Production Manager", "+254 711 234 500", "recycling@twendegreen.co.ke", 85000, daysAgoISO(320)],
      ["EMP-003", "Rose Atieno", "Sorting Line", "Lead Material Sorter", "+254 722 331 009", "rose.a@twendegreen.co.ke", 38000, daysAgoISO(240)],
      ["EMP-004", "Peter Kariuki", "Shredding & Washing", "Shredder Operator", "+254 714 552 801", "peter.k@twendegreen.co.ke", 42000, daysAgoISO(210)],
      ["EMP-005", "Dennis Kipkemoi", "Press Moulding", "Moulding Technician", "+254 725 891 440", "dennis.k@twendegreen.co.ke", 48000, daysAgoISO(190)],
      ["EMP-006", "Lydia Njoki", "Carpentry & Finishing", "Furniture Fabricator", "+254 719 774 320", "lydia.n@twendegreen.co.ke", 45000, daysAgoISO(150)],
    ];
    for (const emp of employees) {
      tx.prepare(
        `INSERT INTO employees (employee_code, full_name, department, role_title, phone, email, monthly_salary_kes, status, hire_date, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 1)`
      ).run(...emp);
    }

    // 17. Community Events & Participants
    const events = [
      ["EVT-2026-01", "Nairobi River Clean-Up & Plastic Recovery Drive", "Community clean-up campaigns", daysAgoISO(19, 8), "Kibera - Nairobi River Basin", "Nairobi", "Joint community mobilization recovering HDPE and PET bottles along Nairobi River tributaries.", "Kenya Circular Economy Alliance", 85, 76, 1420, "HDPE, PET, OTHER_RECYCLABLE", "COMPLETED"],
      ["EVT-2026-02", "Mombasa Nyali Beach Plastic Collection", "Plastic collection drives", daysAgoISO(7, 7), "Nyali Public Beach, Mombasa", "Mombasa", "Coastal volunteer drive collecting marine-bound plastics for coastal recovery sorting.", "Mombasa Coastal Plastic Recovery", 60, 54, 980, "PET, HDPE", "COMPLETED"],
      ["EVT-2026-03", "Jamhuri Green Schools Recycling Awareness Day", "School environmental education", daysAheadISO(5, 9), "St. Mary's Secondary School, Makadara", "Nairobi", "Hands-on demonstration showing students how bottle waste becomes classroom desks.", "TWENDE GREEN Eco-Manufacturing Ltd", 45, 0, 0, "HDPE, PET", "UPCOMING"],
      ["EVT-2026-04", "World Environment Day Circular Plastic Summit", "Environmental Day", daysAheadISO(18, 9), "Uhuru Gardens, Nairobi", "Nairobi", "County-wide plastic collection drive, volunteer onboarding, and eco-furniture exhibition.", "NEMA Kenya & TWENDE GREEN", 120, 0, 0, "HDPE, PET, HDB, OTHER_RECYCLABLE", "UPCOMING"],
    ];
    for (const ev of events) {
      tx.prepare(
        `INSERT INTO community_events
         (event_code, name, event_type, event_date, venue, county, description, organizer, registered_volunteers, participating_volunteers, waste_collected_kg, plastic_categories_collected, status, is_sample, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
      ).run(...ev);
    }

    tx.prepare(
      "INSERT INTO event_participants (event_id, volunteer_id, attendance_status, waste_contributed_kg, notes) VALUES (1, 1, 'ATTENDED', 120, 'Led sorting team')"
    ).run();
    tx.prepare(
      "INSERT INTO event_participants (event_id, volunteer_id, attendance_status, waste_contributed_kg, notes) VALUES (2, 2, 'ATTENDED', 145, 'Coastal team lead')"
    ).run();
    tx.prepare(
      "INSERT INTO event_participants (event_id, volunteer_id, attendance_status, waste_contributed_kg, notes) VALUES (3, 1, 'REGISTERED', 0, 'Confirmed attendance')"
    ).run();

    // 18. Notifications
    const notifs = [
      ["New Waste Delivery Pending Verification", "Truck KDL 889Q delivered 1,200 kg of HDPE from Westlands Hospitality Group (Ref: COL-20261204-Q115).", "WARNING", "RECYCLING_COMPANY", "waste-collection", "COL-20261204-Q115"],
      ["New Coastal Delivery Awaiting Check", "Truck KDM 517R delivered 950 kg of PET at Mtwapa Sorting Yard (Ref: COL-20261204-R116).", "INFO", "ALL", "waste-collection", "COL-20261204-R116"],
      ["Batch Ready for Press Moulding", "Batch BATCH-20261120-HD02 (2,780 kg cleaned HDPE) has completed cleaning and awaits press moulding.", "SUCCESS", "RECYCLING_COMPANY", "production", "BATCH-20261120-HD02"],
      ["Outstanding Customer Invoices", "2 invoices totaling KES 114,500.00 have unpaid balances (Rift Valley Eco Academy & Nairobi County Parks Dept).", "WARNING", "SUPER_ADMIN", "finance", "INV-2026-1003"],
      ["Upcoming Community Event", "Jamhuri Green Schools Recycling Awareness Day starts in 5 days at St. Mary's Secondary School.", "INFO", "VOLUNTEER", "events", "EVT-2026-03"],
    ];
    for (const n of notifs) {
      tx.prepare(
        "INSERT INTO notifications (title, message, severity, target_role, related_module, related_ref) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(...n);
    }

    // 19. System Settings
    const settings = [
      ["currency", "KES", "Default currency code (Kenyan Shilling)"],
      ["timezone", "Africa/Nairobi", "Default timezone (EAT UTC+3)"],
      ["date_format", "DD/MM/YYYY", "Default date format"],
      ["weight_unit", "kg", "Default operational weight unit"],
      ["iot_api_key", "TWENDE-IOT-NRB-2026-KEY", "API key for digital weighbridges and truck GPS hardware"],
      ["carbon_methodology", "EPA WARM v16 / UNEP Lifecycle Substitution Factors (Estimated, not directly measured)", "Methodology disclosure for carbon savings calculations"],
      ["sample_data_banner", "true", "Show clearly labelled sample data indicator"],
    ];
    for (const s of settings) {
      tx.prepare("INSERT OR IGNORE INTO system_settings (key, value, description) VALUES (?, ?, ?)").run(...s);
    }

    // 20. Initial Audit Log
    tx.prepare(
      "INSERT INTO audit_logs (user_id, user_email, user_role, action, entity_type, entity_id, details) VALUES (1, 'admin@twendegreen.co.ke', 'SUPER_ADMIN', 'SYSTEM_INITIALIZED', 'database', 'seed', 'Seeded TWENDE GREEN Kenyan sample dataset')"
    ).run();

    seedSampleRequests(tx);
  });
}

const globalForSeed = globalThis as unknown as { __twendeRequestsSeeded?: boolean };

function seedSampleRequestsOnce() {
  if (globalForSeed.__twendeRequestsSeeded) return;
  globalForSeed.__twendeRequestsSeeded = true;
  runInTransaction((tx) => seedSampleRequests(tx));
}

/** Demo requests showing each state of the customer / agency -> recycling company flow. Idempotent. */
function seedSampleRequests(db: DatabaseSync) {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM service_requests").get() as { c: number };
  if (existing.c > 0) return;

  const byEmail = (email: string) =>
    db
      .prepare("SELECT id, full_name, phone, agency_id, customer_id, organization_id FROM users WHERE email = ?")
      .get(email) as
      | { id: number; full_name: string; phone: string | null; agency_id: number | null; customer_id: number | null; organization_id: number | null }
      | undefined;

  const customer = byEmail("customer@twendegreen.co.ke");
  const agency = byEmail("agency@twendegreen.co.ke");
  const recycler = byEmail("recycling@twendegreen.co.ke");
  if (!customer || !agency || !recycler || !recycler.organization_id) return;

  const org = db.prepare("SELECT name FROM organizations WHERE id = ?").get(recycler.organization_id) as { name: string } | undefined;
  const orgName = org?.name ?? "Recycling company";
  const cust = customer.customer_id
    ? (db.prepare("SELECT physical_location FROM customers WHERE id = ?").get(customer.customer_id) as { physical_location: string } | undefined)
    : undefined;

  const insertReq = db.prepare(
    `INSERT INTO service_requests
       (request_ref, request_type, title, description, requester_user_id, requester_role, requester_name, requester_phone,
        agency_id, customer_id, plastic_category_code, estimated_weight_kg, location, preferred_date, status,
        responded_by_user_id, responded_by_name, responding_org_id, responding_org_name, response_message,
        scheduled_date, responded_at, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  const insertMsg = db.prepare(
    `INSERT INTO request_messages (request_id, sender_user_id, sender_name, sender_role, sender_org_id, message, kind, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const dateOnly = (iso: string) => iso.slice(0, 10);

  // 1. Customer pickup request, still waiting for a recycler
  insertReq.run(
    "REQ-SAMPLE-0001", "WASTE_PICKUP", "Pickup of 120 kg PET bottles",
    "Clean, crushed PET bottles from our estate clean-up. Bagged in 20 sacks near the gate.",
    customer.id, "CUSTOMER", customer.full_name, customer.phone, null, customer.customer_id,
    "PET", 120, cust?.physical_location ?? "Nairobi", dateOnly(daysAheadISO(3)), "PENDING",
    null, null, null, null, null, null, null, daysAgoISO(0, 8), daysAgoISO(0, 8)
  );

  // 2. Agency delivery slot, accepted with a reply
  const r2 = insertReq.run(
    "REQ-SAMPLE-0002", "DELIVERY_SLOT", "Slot for 3.2 t HDPE from Dandora hub",
    "Sorted HDPE crates, one truck (KDK 412M). Need a weighbridge slot before noon.",
    agency.id, "COLLECTION_AGENCY", agency.full_name, agency.phone, agency.agency_id, null,
    "HDPE", 3200, "Dandora Recovery Hub", dateOnly(daysAheadISO(2)), "ACCEPTED",
    recycler.id, recycler.full_name, recycler.organization_id, orgName,
    "Slot confirmed. Please arrive at Gate 2 between 9:00 and 11:30.",
    dateOnly(daysAheadISO(2)), daysAgoISO(1, 15), daysAgoISO(2, 16), daysAgoISO(1, 15)
  );
  const r2id = Number(r2.lastInsertRowid);
  insertMsg.run(r2id, recycler.id, recycler.full_name, "RECYCLING_COMPANY", recycler.organization_id,
    "Slot confirmed. Please arrive at Gate 2 between 9:00 and 11:30.", "ACCEPTED", daysAgoISO(1, 15));
  insertMsg.run(r2id, agency.id, agency.full_name, "COLLECTION_AGENCY", null,
    "Thanks. Driver Samuel Mwangi will be on site, phone +254 712 330 110.", "REPLY", daysAgoISO(1, 16));

  // 3. Customer pickup the recycler had to decline
  const r3 = insertReq.run(
    "REQ-SAMPLE-0003", "WASTE_PICKUP", "Pickup of 40 kg mixed plastics",
    "Mixed household plastics, not sorted.",
    customer.id, "CUSTOMER", customer.full_name, customer.phone, null, customer.customer_id,
    "OTHER_RECYCLABLE", 40, "Kisumu, Milimani", dateOnly(daysAheadISO(5)), "DECLINED",
    recycler.id, recycler.full_name, recycler.organization_id, orgName,
    "Kisumu is outside our current pickup zone, and 40 kg is below our minimum pickup load of 100 kg.",
    null, daysAgoISO(3, 11), daysAgoISO(4, 9), daysAgoISO(3, 11)
  );
  insertMsg.run(Number(r3.lastInsertRowid), recycler.id, recycler.full_name, "RECYCLING_COMPANY", recycler.organization_id,
    "Kisumu is outside our current pickup zone, and 40 kg is below our minimum pickup load of 100 kg.", "DECLINED", daysAgoISO(3, 11));
}
