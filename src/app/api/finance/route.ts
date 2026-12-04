import { NextRequest, NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/auth";
import { getDb, runInTransaction, logAudit, createNotification, toPlainRows, toPlainRow } from "@/lib/db";
import { sanitizeText } from "@/lib/crypto";
import { generateRef } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireModuleAccess("finance");
  if (auth.error) return auth.error;
  const { user } = auth;
  const db = getDb();

  // Customers only see their own orders, invoices, and payments!
  if (user.role_code === "CUSTOMER") {
    const custId = user.customer_id ?? -1;
    const invoices = toPlainRows(
      db
        .prepare(
          `SELECT i.*, s.sale_ref, s.quantity, s.unit_price_kes, s.order_status, p.name AS product_name, c.name AS customer_name
           FROM invoices i
           JOIN sales s ON s.id = i.sale_id
           JOIN products p ON p.id = s.product_id
           JOIN customers c ON c.id = i.customer_id
           WHERE i.customer_id = ? ORDER BY i.id DESC`
        )
        .all(custId)
    );
    const payments = toPlainRows(
      db.prepare("SELECT * FROM payments WHERE customer_id = ? ORDER BY id DESC").all(custId)
    );
    const customer = toPlainRow(db.prepare("SELECT * FROM customers WHERE id = ?").get(custId));
    return NextResponse.json({ roleScoped: true, customer, invoices, payments, expenses: [], sales: [] });
  }

  // Only SUPER_ADMIN and RECYCLING_COMPANY can view full organizational finances
  const sales = toPlainRows(
    db
      .prepare(
        `SELECT s.*, c.name AS customer_name, p.name AS product_name, i.invoice_number, i.status AS invoice_status
         FROM sales s
         JOIN customers c ON c.id = s.customer_id
         JOIN products p ON p.id = s.product_id
         LEFT JOIN invoices i ON i.sale_id = s.id
         ORDER BY s.id DESC`
      )
      .all()
  );

  const invoices = toPlainRows(
    db
      .prepare(
        `SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, s.sale_ref, s.quantity, p.name AS product_name
         FROM invoices i
         JOIN customers c ON c.id = i.customer_id
         JOIN sales s ON s.id = i.sale_id
         JOIN products p ON p.id = s.product_id
         ORDER BY i.id DESC`
      )
      .all()
  );

  const payments = toPlainRows(
    db
      .prepare(
        `SELECT pay.*, c.name AS customer_name, i.invoice_number
         FROM payments pay
         LEFT JOIN customers c ON c.id = pay.customer_id
         LEFT JOIN invoices i ON i.id = pay.invoice_id
         ORDER BY pay.id DESC`
      )
      .all()
  );

  const expenses = toPlainRows(
    db.prepare("SELECT * FROM expenses WHERE archived_at IS NULL ORDER BY id DESC").all()
  );

  const summary = toPlainRow<{
    total_revenue_kes: number;
    total_expenses_kes: number;
    total_outstanding_kes: number;
    total_sales_kes: number;
  }>(
    db
      .prepare(
        `SELECT
           (SELECT COALESCE(SUM(amount_kes), 0) FROM payments) AS total_revenue_kes,
           (SELECT COALESCE(SUM(amount_kes), 0) FROM expenses WHERE archived_at IS NULL) AS total_expenses_kes,
           (SELECT COALESCE(SUM(balance_kes), 0) FROM invoices WHERE status != 'PAID') AS total_outstanding_kes,
           (SELECT COALESCE(SUM(total_amount_kes), 0) FROM sales) AS total_sales_kes`
      )
      .get()
  )!;

  const customers = toPlainRows(
    db.prepare("SELECT id, name, customer_code FROM customers WHERE archived_at IS NULL ORDER BY name ASC").all()
  );
  const products = toPlainRows(
    db.prepare("SELECT id, name, selling_price_kes, quantity_available FROM products WHERE archived_at IS NULL").all()
  );

  return NextResponse.json({
    roleScoped: false,
    summary: {
      ...summary,
      net_profit_kes: summary.total_revenue_kes - summary.total_expenses_kes,
    },
    sales,
    invoices,
    payments,
    expenses,
    lookups: { customers, products },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireModuleAccess("finance");
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 30); // CREATE_SALE | RECORD_PAYMENT | RECORD_EXPENSE

    if (action === "CREATE_SALE") {
      // Both Customers (for themselves) and Admin/Company can place orders
      const customerId =
        user.role_code === "CUSTOMER"
          ? user.customer_id
          : Number(body.customerId);
      const productId = Number(body.productId);
      const quantity = Number(body.quantity);
      const notes = sanitizeText(body.notes, 250);

      if (!customerId || !productId || Number.isNaN(quantity) || quantity <= 0) {
        return NextResponse.json({ error: "Customer, product, and positive quantity are required." }, { status: 400 });
      }

      const sale = runInTransaction((db) => {
        const product = toPlainRow<{
          id: number;
          name: string;
          selling_price_kes: number;
          quantity_available: number;
        }>(db.prepare("SELECT * FROM products WHERE id = ? AND archived_at IS NULL").get(productId));
        if (!product) throw new Error("PRODUCT_NOT_FOUND");
        if (product.quantity_available < quantity) {
          throw new Error(`INSUFFICIENT_PRODUCT_STOCK:${product.quantity_available}`);
        }

        const customer = toPlainRow<{ id: number; name: string }>(
          db.prepare("SELECT id, name FROM customers WHERE id = ? AND archived_at IS NULL").get(customerId)
        );
        if (!customer) throw new Error("CUSTOMER_NOT_FOUND");

        const totalKes = Number((product.selling_price_kes * quantity).toFixed(2));
        const saleRef = generateRef("SALE");
        const invNum = generateRef("INV");
        const dueDate = new Date(Date.now() + 14 * 86400000).toISOString();

        // Deduct product stock atomically
        db.prepare("UPDATE products SET quantity_available = quantity_available - ? WHERE id = ?").run(quantity, productId);

        const sRes = db
          .prepare(
            `INSERT INTO sales (sale_ref, customer_id, product_id, quantity, unit_price_kes, total_amount_kes, order_status, sale_date, notes, is_sample, created_by)
             VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', datetime('now'), ?, 0, ?)`
          )
          .run(saleRef, customerId, productId, quantity, product.selling_price_kes, totalKes, notes, user.id);

        const saleId = Number(sRes.lastInsertRowid);
        db.prepare(
          `INSERT INTO invoices (invoice_number, sale_id, customer_id, amount_kes, paid_kes, balance_kes, status, issued_date, due_date, is_sample)
           VALUES (?, ?, ?, ?, 0, ?, 'UNPAID', datetime('now'), ?, 0)`
        ).run(invNum, saleId, customerId, totalKes, totalKes, dueDate);

        db.prepare(
          "UPDATE customers SET total_purchases_kes = total_purchases_kes + ?, outstanding_balance_kes = outstanding_balance_kes + ? WHERE id = ?"
        ).run(totalKes, totalKes, customerId);

        createNotification(db, {
          title: `New Customer Order: ${saleRef}`,
          message: `${customer.name} ordered ${quantity}x ${product.name} (KES ${totalKes.toLocaleString()}). Invoice ${invNum} generated.`,
          severity: "INFO",
          targetRole: "RECYCLING_COMPANY",
          relatedModule: "finance",
          relatedRef: invNum,
        });

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "SALE_AND_INVOICE_CREATED",
          entityType: "sales",
          entityId: saleRef,
          details: `${customer.name} purchased ${quantity}x ${product.name} for KES ${totalKes} (${invNum})`,
        });

        return { sale_ref: saleRef, invoice_number: invNum, total_amount_kes: totalKes };
      });

      emitRealtimeEvent({
        type: "SALE_CREATED",
        message: `New sale ${sale.sale_ref} & invoice ${sale.invoice_number} created`,
        payload: sale,
      });
      emitRealtimeEvent({ type: "PRODUCT_UPDATED", message: "Product stock updated after sale" });
      emitRealtimeEvent({ type: "FINANCE_UPDATED", message: "Financial ledger updated" });

      return NextResponse.json({ sale }, { status: 201 });
    }

    // Only Admin and Recycling Company can record payments & expenses
    if (!["SUPER_ADMIN", "RECYCLING_COMPANY"].includes(user.role_code)) {
      return NextResponse.json({ error: "Forbidden: unauthorized financial action" }, { status: 403 });
    }

    if (action === "RECORD_PAYMENT") {
      const invoiceId = body.invoiceId ? Number(body.invoiceId) : null;
      const amountKes = Number(body.amountKes);
      const method = sanitizeText(body.method || "M-Pesa Paybill", 60);
      const category = sanitizeText(body.category || "Product sales", 60);
      const notes = sanitizeText(body.notes, 250);

      if (Number.isNaN(amountKes) || amountKes <= 0) {
        return NextResponse.json({ error: "Payment amount must be greater than 0 KES." }, { status: 400 });
      }

      const payment = runInTransaction((db) => {
        let customerId: number | null = body.customerId ? Number(body.customerId) : null;

        if (invoiceId) {
          const inv = toPlainRow<{
            id: number;
            invoice_number: string;
            customer_id: number;
            amount_kes: number;
            paid_kes: number;
            balance_kes: number;
          }>(db.prepare("SELECT * FROM invoices WHERE id = ?").get(invoiceId));
          if (!inv) throw new Error("INVOICE_NOT_FOUND");
          if (amountKes > inv.balance_kes + 0.01) {
            throw new Error("PAYMENT_EXCEEDS_BALANCE");
          }

          customerId = inv.customer_id;
          const newPaid = Number((inv.paid_kes + amountKes).toFixed(2));
          const newBal = Number(Math.max(0, inv.amount_kes - newPaid).toFixed(2));
          const newStatus = newBal === 0 ? "PAID" : "PARTIAL";

          db.prepare("UPDATE invoices SET paid_kes = ?, balance_kes = ?, status = ? WHERE id = ?").run(
            newPaid,
            newBal,
            newStatus,
            invoiceId
          );
          db.prepare(
            "UPDATE customers SET outstanding_balance_kes = MAX(0, outstanding_balance_kes - ?) WHERE id = ?"
          ).run(amountKes, inv.customer_id);
        }

        const payRef = generateRef("PAY");
        db.prepare(
          `INSERT INTO payments (payment_ref, invoice_id, customer_id, payment_type, category, amount_kes, method, payment_date, responsible_user, notes, is_sample, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, 0, ?)`
        ).run(
          payRef,
          invoiceId,
          customerId,
          invoiceId ? "CUSTOMER_PAYMENT" : "OTHER_INCOME",
          category,
          amountKes,
          method,
          user.full_name,
          notes,
          user.id
        );

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "PAYMENT_RECORDED",
          entityType: "payments",
          entityId: payRef,
          details: `Recorded KES ${amountKes} (${category}) via ${method}`,
        });

        return { payment_ref: payRef, amount_kes: amountKes };
      });

      emitRealtimeEvent({ type: "FINANCE_UPDATED", message: `Payment ${payment.payment_ref} recorded` });
      return NextResponse.json({ payment }, { status: 201 });
    }

    if (action === "RECORD_EXPENSE") {
      const category = sanitizeText(body.category, 80);
      const description = sanitizeText(body.description, 300);
      const amountKes = Number(body.amountKes);
      const payee = sanitizeText(body.payee, 120);
      const expenseDate = body.expenseDate ? new Date(body.expenseDate).toISOString() : new Date().toISOString();

      if (!category || !description || Number.isNaN(amountKes) || amountKes <= 0) {
        return NextResponse.json({ error: "Expense category, description, and positive KES amount are required." }, { status: 400 });
      }

      const exp = runInTransaction((db) => {
        const expRef = generateRef("EXP");
        db.prepare(
          `INSERT INTO expenses (expense_ref, category, description, amount_kes, payee, expense_date, responsible_user, status, is_sample, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', 0, ?)`
        ).run(expRef, category, description, amountKes, payee, expenseDate, user.full_name, user.id);

        logAudit(db, {
          userId: user.id,
          userEmail: user.email,
          userRole: user.role_code,
          action: "EXPENSE_RECORDED",
          entityType: "expenses",
          entityId: expRef,
          details: `${category}: KES ${amountKes} to ${payee}`,
        });
        return { expense_ref: expRef, amount_kes: amountKes };
      });

      emitRealtimeEvent({ type: "FINANCE_UPDATED", message: `Expense ${exp.expense_ref} recorded` });
      return NextResponse.json({ expense: exp }, { status: 201 });
    }

    return NextResponse.json({ error: "Invalid finance action." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith("INSUFFICIENT_PRODUCT_STOCK:")) {
        return NextResponse.json(
          { error: `Insufficient product inventory. Only ${err.message.split(":")[1]} units available.` },
          { status: 400 }
        );
      }
      if (err.message === "PAYMENT_EXCEEDS_BALANCE") {
        return NextResponse.json({ error: "Payment exceeds outstanding invoice balance." }, { status: 400 });
      }
    }
    console.error("Finance POST error:", err);
    return NextResponse.json({ error: "Financial transaction failed." }, { status: 500 });
  }
}
