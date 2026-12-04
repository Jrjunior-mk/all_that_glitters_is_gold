import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function resolveDataDir(): string {
  if (process.env.TWENDE_DATA_DIR) return process.env.TWENDE_DATA_DIR;
  if (process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), "twende-green-data");
  }
  return path.join(process.cwd(), "data");
}

const DATA_DIR = resolveDataDir();
const DB_PATH = path.join(DATA_DIR, "twende_green.db");

const globalForDb = globalThis as unknown as {
  __twendeDb?: DatabaseSync;
  __twendeInitialized?: boolean;
};

function openDatabase(): DatabaseSync {
  if (!fs.existsSync(/*turbopackIgnore: true*/ DATA_DIR)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__twendeDb) {
    globalForDb.__twendeDb = openDatabase();
  }
  if (!globalForDb.__twendeInitialized) {
    initSchema(globalForDb.__twendeDb);
    globalForDb.__twendeInitialized = true;
  }
  return globalForDb.__twendeDb;
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE TRANSACTION;");
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore rollback error if already rolled back
    }
    throw err;
  }
}

export function toPlainRows<T = Record<string, unknown>>(rows: unknown[]): T[] {
  return rows.map((r) => ({ ...(r as Record<string, unknown>) })) as T[];
}

export function toPlainRow<T = Record<string, unknown>>(row: unknown): T | null {
  if (!row) return null;
  return { ...(row as Record<string, unknown>) } as T;
}

export function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      org_type TEXT NOT NULL,
      registration_number TEXT,
      county TEXT DEFAULT 'Nairobi',
      address TEXT,
      phone TEXT,
      email TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT,
      role_code TEXT NOT NULL,
      organization_id INTEGER REFERENCES organizations(id),
      agency_id INTEGER,
      customer_id INTEGER,
      volunteer_id INTEGER,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_sample INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS collection_agencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER REFERENCES organizations(id),
      name TEXT NOT NULL,
      license_number TEXT,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      county TEXT NOT NULL DEFAULT 'Nairobi',
      service_zone TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agency_id INTEGER NOT NULL REFERENCES collection_agencies(id),
      full_name TEXT NOT NULL,
      national_id_or_ref TEXT NOT NULL,
      license_number TEXT NOT NULL,
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS trucks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agency_id INTEGER NOT NULL REFERENCES collection_agencies(id),
      registration_number TEXT UNIQUE NOT NULL,
      driver_id INTEGER REFERENCES drivers(id),
      capacity_kg REAL NOT NULL DEFAULT 3000,
      operational_status TEXT NOT NULL DEFAULT 'ACTIVE',
      last_collection_at TEXT,
      latitude REAL DEFAULT -1.2921,
      longitude REAL DEFAULT 36.8219,
      gps_device_id TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS collection_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      county TEXT NOT NULL DEFAULT 'Nairobi',
      ward_or_area TEXT,
      location_type TEXT NOT NULL DEFAULT 'Hub',
      latitude REAL NOT NULL DEFAULT -1.2921,
      longitude REAL NOT NULL DEFAULT 36.8219,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      supplier_type TEXT NOT NULL DEFAULT 'Household',
      phone TEXT,
      email TEXT,
      location_id INTEGER REFERENCES collection_locations(id),
      address TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS plastic_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      recyclable INTEGER NOT NULL DEFAULT 1,
      configurable_note TEXT,
      emission_factor_kg_co2_per_kg REAL NOT NULL DEFAULT 1.5,
      valuation_kes_per_kg REAL NOT NULL DEFAULT 25
    );

    CREATE TABLE IF NOT EXISTS collection_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_ref TEXT UNIQUE NOT NULL,
      collection_datetime TEXT NOT NULL,
      agency_id INTEGER NOT NULL REFERENCES collection_agencies(id),
      truck_id INTEGER NOT NULL REFERENCES trucks(id),
      driver_id INTEGER REFERENCES drivers(id),
      driver_name TEXT NOT NULL,
      driver_ref TEXT NOT NULL,
      location_id INTEGER REFERENCES collection_locations(id),
      location_name TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id),
      supplier_name TEXT NOT NULL,
      plastic_category_code TEXT NOT NULL REFERENCES plastic_categories(code),
      gross_weight_kg REAL NOT NULL CHECK (gross_weight_kg >= 0),
      tare_weight_kg REAL NOT NULL CHECK (tare_weight_kg >= 0),
      net_weight_kg REAL NOT NULL CHECK (net_weight_kg >= 0),
      unit TEXT NOT NULL DEFAULT 'kg',
      notes TEXT,
      attachment_url TEXT,
      receiving_officer TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
      verified_by INTEGER REFERENCES users(id),
      verified_at TEXT,
      iot_scale_id TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plastic_category_code TEXT UNIQUE NOT NULL REFERENCES plastic_categories(code),
      opening_stock_kg REAL NOT NULL DEFAULT 0,
      stock_received_kg REAL NOT NULL DEFAULT 0,
      stock_issued_kg REAL NOT NULL DEFAULT 0,
      current_stock_kg REAL NOT NULL DEFAULT 0 CHECK (current_stock_kg >= 0),
      low_stock_threshold_kg REAL NOT NULL DEFAULT 500,
      storage_location TEXT NOT NULL DEFAULT 'Nairobi Industrial Area Warehouse A',
      unit_value_kes REAL NOT NULL DEFAULT 25,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_ref TEXT UNIQUE NOT NULL,
      plastic_category_code TEXT NOT NULL REFERENCES plastic_categories(code),
      tx_type TEXT NOT NULL CHECK (tx_type IN ('RECEIVE','ISSUE','ADJUSTMENT','LOSS')),
      quantity_received_kg REAL NOT NULL DEFAULT 0,
      quantity_issued_kg REAL NOT NULL DEFAULT 0,
      balance_after_kg REAL NOT NULL CHECK (balance_after_kg >= 0),
      supplier_name TEXT,
      agency_name TEXT,
      batch_ref TEXT,
      storage_location TEXT NOT NULL DEFAULT 'Warehouse A',
      processing_status TEXT NOT NULL DEFAULT 'RECORDED',
      responsible_employee TEXT NOT NULL,
      notes TEXT,
      tx_datetime TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS recycling_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_number TEXT UNIQUE NOT NULL,
      plastic_category_code TEXT NOT NULL REFERENCES plastic_categories(code),
      source_collection_ref TEXT,
      received_weight_kg REAL NOT NULL CHECK (received_weight_kg > 0),
      current_stage TEXT NOT NULL DEFAULT 'RECEIVING',
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
      receiving_officer TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT,
      notes TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS sorting_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER UNIQUE NOT NULL REFERENCES recycling_batches(id),
      quantity_received_kg REAL NOT NULL,
      quantity_sorted_kg REAL NOT NULL,
      quantity_accepted_kg REAL NOT NULL,
      quantity_rejected_kg REAL NOT NULL,
      sorting_employee TEXT NOT NULL,
      sorting_date TEXT NOT NULL,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shredding_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER UNIQUE NOT NULL REFERENCES recycling_batches(id),
      input_weight_kg REAL NOT NULL,
      shredded_weight_kg REAL NOT NULL,
      material_loss_kg REAL NOT NULL,
      machine_id TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      shredding_date TEXT NOT NULL,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cleaning_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER UNIQUE NOT NULL REFERENCES recycling_batches(id),
      weight_before_kg REAL NOT NULL,
      weight_after_kg REAL NOT NULL,
      water_consumption_liters REAL,
      duration_minutes INTEGER NOT NULL,
      rejected_contaminated_kg REAL NOT NULL,
      cleaning_date TEXT NOT NULL,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS moulding_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER UNIQUE NOT NULL REFERENCES recycling_batches(id),
      material_input_kg REAL NOT NULL,
      machine_id TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      energy_kwh REAL,
      boards_produced INTEGER NOT NULL CHECK (boards_produced > 0),
      board_dimensions TEXT NOT NULL DEFAULT '2400mm x 1200mm',
      thickness_mm REAL NOT NULL DEFAULT 18,
      final_board_weight_kg REAL NOT NULL,
      production_batch_number TEXT UNIQUE NOT NULL,
      moulding_date TEXT NOT NULL,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recycled_boards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      production_batch_number TEXT NOT NULL,
      plastic_category_code TEXT NOT NULL,
      dimensions TEXT NOT NULL,
      thickness_mm REAL NOT NULL,
      weight_per_board_kg REAL NOT NULL,
      quantity_produced INTEGER NOT NULL,
      quantity_available INTEGER NOT NULL CHECK (quantity_available >= 0),
      unit_cost_kes REAL NOT NULL DEFAULT 1450,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      image_url TEXT,
      description TEXT,
      boards_per_unit INTEGER NOT NULL DEFAULT 2,
      materials_consumed_desc TEXT,
      production_cost_kes REAL NOT NULL DEFAULT 0,
      selling_price_kes REAL NOT NULL DEFAULT 0,
      quantity_manufactured INTEGER NOT NULL DEFAULT 0,
      quantity_available INTEGER NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
      manufacturing_date TEXT,
      quality_inspection_status TEXT NOT NULL DEFAULT 'PASSED',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS production_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_ref TEXT UNIQUE NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id),
      board_batch_id INTEGER REFERENCES recycled_boards(id),
      boards_consumed INTEGER NOT NULL,
      quantity_targeted INTEGER NOT NULL,
      quantity_passed INTEGER NOT NULL,
      quantity_rejected INTEGER NOT NULL DEFAULT 0,
      production_loss_kg REAL NOT NULL DEFAULT 0,
      production_cost_total_kes REAL NOT NULL DEFAULT 0,
      quality_status TEXT NOT NULL DEFAULT 'PASSED',
      manufacturing_date TEXT NOT NULL,
      supervisor TEXT NOT NULL,
      notes TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT NOT NULL,
      email TEXT,
      physical_location TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Businesses',
      total_purchases_kes REAL NOT NULL DEFAULT 0,
      outstanding_balance_kes REAL NOT NULL DEFAULT 0,
      registration_date TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_ref TEXT UNIQUE NOT NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price_kes REAL NOT NULL,
      total_amount_kes REAL NOT NULL,
      order_status TEXT NOT NULL DEFAULT 'CONFIRMED',
      sale_date TEXT NOT NULL,
      notes TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT UNIQUE NOT NULL,
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      amount_kes REAL NOT NULL,
      paid_kes REAL NOT NULL DEFAULT 0,
      balance_kes REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'UNPAID',
      issued_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_ref TEXT UNIQUE NOT NULL,
      invoice_id INTEGER REFERENCES invoices(id),
      customer_id INTEGER REFERENCES customers(id),
      payment_type TEXT NOT NULL DEFAULT 'CUSTOMER_PAYMENT',
      category TEXT NOT NULL DEFAULT 'Product sales',
      amount_kes REAL NOT NULL CHECK (amount_kes > 0),
      method TEXT NOT NULL DEFAULT 'M-Pesa / Bank Transfer',
      payment_date TEXT NOT NULL,
      responsible_user TEXT NOT NULL,
      notes TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_ref TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount_kes REAL NOT NULL CHECK (amount_kes > 0),
      payee TEXT,
      expense_date TEXT NOT NULL,
      responsible_user TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'APPROVED',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS partners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      partner_type TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      county TEXT DEFAULT 'Nairobi',
      contribution_summary TEXT,
      agreement_status TEXT NOT NULL DEFAULT 'ACTIVE',
      performance_score INTEGER DEFAULT 90,
      activities_count INTEGER DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      department TEXT NOT NULL,
      role_title TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      monthly_salary_kes REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      hire_date TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS volunteers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      county TEXT DEFAULT 'Nairobi',
      skills_or_interest TEXT,
      total_events_attended INTEGER NOT NULL DEFAULT 0,
      total_waste_collected_kg REAL NOT NULL DEFAULT 0,
      registered_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS community_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_date TEXT NOT NULL,
      venue TEXT NOT NULL,
      county TEXT DEFAULT 'Nairobi',
      description TEXT,
      organizer TEXT NOT NULL,
      registered_volunteers INTEGER NOT NULL DEFAULT 0,
      participating_volunteers INTEGER NOT NULL DEFAULT 0,
      waste_collected_kg REAL NOT NULL DEFAULT 0,
      plastic_categories_collected TEXT,
      photo_url TEXT,
      event_report TEXT,
      status TEXT NOT NULL DEFAULT 'UPCOMING',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES community_events(id),
      volunteer_id INTEGER NOT NULL REFERENCES volunteers(id),
      attendance_status TEXT NOT NULL DEFAULT 'REGISTERED',
      waste_contributed_kg REAL NOT NULL DEFAULT 0,
      notes TEXT,
      registered_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, volunteer_id)
    );

    CREATE TABLE IF NOT EXISTS environmental_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metric_date TEXT NOT NULL,
      plastic_collected_kg REAL NOT NULL DEFAULT 0,
      plastic_recycled_kg REAL NOT NULL DEFAULT 0,
      landfill_diverted_kg REAL NOT NULL DEFAULT 0,
      estimated_co2_avoided_kg REAL NOT NULL DEFAULT 0,
      methodology_note TEXT NOT NULL DEFAULT 'Estimated using configurable EPA WARM / UNEP emission factors',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'INFO',
      target_role TEXT DEFAULT 'ALL',
      related_module TEXT,
      related_ref TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      user_email TEXT,
      user_role TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS iot_telemetry_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      device_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_status TEXT NOT NULL DEFAULT 'RECEIVED',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Requests raised by customers / collection agencies, answered by recycling companies
    CREATE TABLE IF NOT EXISTS service_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_ref TEXT UNIQUE NOT NULL,
      request_type TEXT NOT NULL CHECK (request_type IN ('WASTE_PICKUP','DELIVERY_SLOT','PRODUCT_ENQUIRY','PLASTIC_AVAILABILITY')),
      title TEXT NOT NULL,
      description TEXT,
      requester_user_id INTEGER NOT NULL REFERENCES users(id),
      requester_role TEXT NOT NULL,
      requester_name TEXT NOT NULL,
      requester_phone TEXT,
      agency_id INTEGER REFERENCES collection_agencies(id),
      customer_id INTEGER REFERENCES customers(id),
      plastic_category_code TEXT REFERENCES plastic_categories(code),
      estimated_weight_kg REAL CHECK (estimated_weight_kg IS NULL OR estimated_weight_kg >= 0),
      location TEXT,
      preferred_date TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED','COMPLETED')),
      responded_by_user_id INTEGER REFERENCES users(id),
      responded_by_name TEXT,
      responding_org_id INTEGER REFERENCES organizations(id),
      responding_org_name TEXT,
      response_message TEXT,
      scheduled_date TEXT,
      responded_at TEXT,
      completed_at TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status);
    CREATE INDEX IF NOT EXISTS idx_service_requests_requester ON service_requests(requester_user_id);

    CREATE TABLE IF NOT EXISTS request_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
      sender_user_id INTEGER REFERENCES users(id),
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_org_id INTEGER REFERENCES organizations(id),
      message TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'REPLY' CHECK (kind IN ('REPLY','ACCEPTED','DECLINED','CANCELLED','COMPLETED')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_request_messages_request ON request_messages(request_id);
  `);

  migrateSchema(db);
}

// Lightweight in-place migrations for databases created before a column existed.
function migrateSchema(db: DatabaseSync) {
  const notifCols = db.prepare("PRAGMA table_info(notifications)").all() as Array<{ name: string }>;
  if (!notifCols.some((c) => c.name === "target_user_id")) {
    // NULL = role-wide broadcast (existing behaviour); a value = private to that user
    db.exec("ALTER TABLE notifications ADD COLUMN target_user_id INTEGER REFERENCES users(id)");
  }

  const requestTable = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'service_requests'"
  ).get() as { sql: string } | undefined;
  if (requestTable && !requestTable.sql.includes("PLASTIC_AVAILABILITY")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("ALTER TABLE request_messages RENAME TO request_messages_migration");
    db.exec("ALTER TABLE service_requests RENAME TO service_requests_migration");
    db.exec(`
      CREATE TABLE service_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_ref TEXT UNIQUE NOT NULL,
        request_type TEXT NOT NULL CHECK (request_type IN ('WASTE_PICKUP','DELIVERY_SLOT','PRODUCT_ENQUIRY','PLASTIC_AVAILABILITY')),
        title TEXT NOT NULL,
        description TEXT,
        requester_user_id INTEGER NOT NULL REFERENCES users(id),
        requester_role TEXT NOT NULL,
        requester_name TEXT NOT NULL,
        requester_phone TEXT,
        agency_id INTEGER REFERENCES collection_agencies(id),
        customer_id INTEGER REFERENCES customers(id),
        plastic_category_code TEXT REFERENCES plastic_categories(code),
        estimated_weight_kg REAL CHECK (estimated_weight_kg IS NULL OR estimated_weight_kg >= 0),
        location TEXT,
        preferred_date TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED','COMPLETED')),
        responded_by_user_id INTEGER REFERENCES users(id),
        responded_by_name TEXT,
        responding_org_id INTEGER REFERENCES organizations(id),
        responding_org_name TEXT,
        response_message TEXT,
        scheduled_date TEXT,
        responded_at TEXT,
        completed_at TEXT,
        is_sample INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
      )
    `);
    db.exec(`
      INSERT INTO service_requests
      SELECT id, request_ref, request_type, title, description, requester_user_id, requester_role, requester_name,
             requester_phone, agency_id, customer_id, plastic_category_code, estimated_weight_kg, location,
             preferred_date, status, responded_by_user_id, responded_by_name, responding_org_id,
             responding_org_name, response_message, scheduled_date, responded_at, completed_at, is_sample,
             created_at, updated_at
      FROM service_requests_migration
    `);
    db.exec("DROP TABLE service_requests_migration");
    db.exec(`
      CREATE TABLE request_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
        sender_user_id INTEGER REFERENCES users(id),
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        sender_org_id INTEGER REFERENCES organizations(id),
        message TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'REPLY'
          CHECK (kind IN ('REPLY','ACCEPTED','DECLINED','CANCELLED','COMPLETED')),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
      )
    `);
    db.exec(`
      INSERT INTO request_messages
      SELECT id, request_id, sender_user_id, sender_name, sender_role, sender_org_id, message, kind, created_at
      FROM request_messages_migration
    `);
    db.exec("DROP TABLE request_messages_migration");
    db.exec("CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_service_requests_requester ON service_requests(requester_user_id)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_request_messages_request ON request_messages(request_id)");
    db.exec("PRAGMA foreign_keys = ON");
  }
}

export function logAudit(
  db: DatabaseSync,
  params: {
    userId?: number | null;
    userEmail?: string | null;
    userRole?: string | null;
    action: string;
    entityType: string;
    entityId?: string | number | null;
    details?: string | null;
  }
) {
  db.prepare(
    `INSERT INTO audit_logs (user_id, user_email, user_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.userId ?? null,
    params.userEmail ?? null,
    params.userRole ?? null,
    params.action,
    params.entityType,
    params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
    params.details ?? null
  );
}

export function createNotification(
  db: DatabaseSync,
  params: {
    title: string;
    message: string;
    severity?: "INFO" | "SUCCESS" | "WARNING" | "ALERT";
    targetRole?: string;
    targetUserId?: number | null;
    relatedModule?: string;
    relatedRef?: string;
  }
) {
  db.prepare(
    `INSERT INTO notifications (title, message, severity, target_role, target_user_id, related_module, related_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.title,
    params.message,
    params.severity ?? "INFO",
    // A user-targeted notification must never fall back to a role-wide broadcast
    params.targetUserId ? "USER" : params.targetRole ?? "ALL",
    params.targetUserId ?? null,
    params.relatedModule ?? null,
    params.relatedRef ?? null
  );
}
