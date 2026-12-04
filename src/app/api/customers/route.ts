import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRows } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("customers");
  if (auth.error) return auth.error;
  const db = getDb();

  const customers = toPlainRows(
    db
      .prepare(
        `SELECT c.*,
                COUNT(s.id) AS orders_count,
                GROUP_CONCAT(DISTINCT p.name) AS products_purchased_list
         FROM customers c
         LEFT JOIN sales s ON s.customer_id = c.id
         LEFT JOIN products p ON p.id = s.product_id
         WHERE c.archived_at IS NULL
         GROUP BY c.id
         ORDER BY c.id DESC`
      )
      .all()
  );
  return NextResponse.json({ customers });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("customers");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const name = sanitizeText(body.name, 140);
    const contactPerson = sanitizeText(body.contactPerson, 120);
    const phone = sanitizeText(body.phone, 40);
    const email = sanitizeText(body.email, 160);
    const physicalLocation = sanitizeText(body.physicalLocation, 160);
    const category = sanitizeText(body.category || "Businesses", 60);

    if (!name || !phone || !physicalLocation) {
      return NextResponse.json({ error: "Customer name, telephone, and physical location are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const code = generateRef("CUST");
      const r = db
        .prepare(
          `INSERT INTO customers (customer_code, name, contact_person, phone, email, physical_location, category, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
        )
        .run(code, name, contactPerson, phone, email, physicalLocation, category);
      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "CUSTOMER_CREATED",
        entityType: "customers",
        entityId: code,
        details: `Registered customer ${name} (${category})`,
      });
      return { id: Number(r.lastInsertRowid), customer_code: code };
    });

    return NextResponse.json({ customer: created }, { status: 201 });
  } catch (err) {
    console.error("Customer POST error:", err);
    return NextResponse.json({ error: "Failed to register customer." }, { status: 500 });
  }
}
