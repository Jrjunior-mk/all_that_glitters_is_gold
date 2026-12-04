import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, toPlainRows } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("employees");
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  // Only SUPER_ADMIN sees salaries; RECYCLING_COMPANY sees operational staff list without private payroll if needed (or we expose salary to SUPER_ADMIN only)
  const employees = toPlainRows(
    db
      .prepare(
        `SELECT id, employee_code, full_name, department, role_title, phone, email,
                ${user.role_code === "SUPER_ADMIN" ? "monthly_salary_kes," : ""}
                status, hire_date, is_sample
         FROM employees WHERE archived_at IS NULL ORDER BY id ASC`
      )
      .all()
  );
  return NextResponse.json({ employees });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("employees");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (user.role_code !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Only Super Administrator can add employees." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const fullName = sanitizeText(body.fullName, 120);
    const department = sanitizeText(body.department, 80);
    const roleTitle = sanitizeText(body.roleTitle, 80);
    const phone = sanitizeText(body.phone, 40);
    const email = sanitizeText(body.email, 160);
    const monthlySalaryKes = Number(body.monthlySalaryKes || 0);

    if (!fullName || !department || !roleTitle) {
      return NextResponse.json({ error: "Full name, department, and role title are required." }, { status: 400 });
    }

    const created = runInTransaction((db) => {
      const code = generateRef("EMP");
      const r = db
        .prepare(
          `INSERT INTO employees (employee_code, full_name, department, role_title, phone, email, monthly_salary_kes, status, hire_date, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now'), 0)`
        )
        .run(code, fullName, department, roleTitle, phone, email, monthlySalaryKes);

      logAudit(db, {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_code,
        action: "EMPLOYEE_CREATED",
        entityType: "employees",
        entityId: code,
        details: `Added employee ${fullName} (${roleTitle})`,
      });
      return { id: Number(r.lastInsertRowid), employee_code: code };
    });

    return NextResponse.json({ employee: created }, { status: 201 });
  } catch (err) {
    console.error("Employees POST error:", err);
    return NextResponse.json({ error: "Failed to add employee." }, { status: 500 });
  }
}
