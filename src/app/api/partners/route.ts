import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRows } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("partners");
  if (auth.error) return auth.error;
  const db = getDb();
  const partners = toPlainRows(
    db.prepare("SELECT * FROM partners WHERE archived_at IS NULL ORDER BY id DESC").all()
  );
  return NextResponse.json({ partners });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("partners");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
    return NextResponse.json({ error: "Forbidden: only Admin or Company can add partners." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const name = sanitizeText(body.name, 140);
    const partnerType = sanitizeText(body.partnerType, 80);
    const contactPerson = sanitizeText(body.contactPerson, 120);
    const phone = sanitizeText(body.phone, 40);
    const email = sanitizeText(body.email, 160);
    const county = sanitizeText(body.county || "Nairobi", 80);
    const contributionSummary = sanitizeText(body.contributionSummary, 400);
    const agreementStatus = sanitizeText(body.agreementStatus || "ACTIVE", 40);

    if (!name || !partnerType) {
      return NextResponse.json({ error: "Partner name and partner type are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const r = db
        .prepare(
          `INSERT INTO partners (name, partner_type, contact_person, phone, email, county, contribution_summary, agreement_status, performance_score, activities_count, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 90, 1, 0)`
        )
        .run(name, partnerType, contactPerson, phone, email, county, contributionSummary, agreementStatus);
      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "PARTNER_CREATED",
        entityType: "partners",
        entityId: Number(r.lastInsertRowid),
        details: `Added partner ${name} (${partnerType})`,
      });
      return { id: Number(r.lastInsertRowid) };
    });

    return NextResponse.json({ partner: created }, { status: 201 });
  } catch (err) {
    console.error("Partner POST error:", err);
    return NextResponse.json({ error: "Failed to create partner." }, { status: 500 });
  }
}
