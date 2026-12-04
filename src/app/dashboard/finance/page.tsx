"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, FileSpreadsheet, FileText, Printer, CreditCard, X } from "lucide-react";
import { formatDateKE, formatKES } from "@/lib/format";
import { exportToExcel, exportTableToPDF, exportInvoicePDF } from "@/lib/export";

interface FinanceData {
  roleScoped: boolean;
  summary?: {
    total_revenue_kes: number;
    total_expenses_kes: number;
    total_outstanding_kes: number;
    total_sales_kes: number;
    net_profit_kes: number;
  };
  sales: Array<Record<string, unknown>>;
  invoices: Array<{
    id: number;
    invoice_number: string;
    sale_ref: string;
    customer_name: string;
    product_name: string;
    quantity: number;
    amount_kes: number;
    paid_kes: number;
    balance_kes: number;
    status: string;
    issued_date: string;
    due_date: string;
  }>;
  payments: Array<Record<string, unknown>>;
  expenses: Array<Record<string, unknown>>;
  lookups?: {
    customers: Array<{ id: number; name: string }>;
    products: Array<{ id: number; name: string; selling_price_kes: number; quantity_available: number }>;
  };
}

const EXPENSE_CATEGORIES = [
  "Truck fuel",
  "Employee salaries",
  "Machine maintenance",
  "Electricity",
  "Water",
  "Transportation",
  "Raw materials",
  "Administrative expenses",
  "Other operational expenses",
];

export default function FinancePage() {
  const [data, setData] = useState<FinanceData | null>(null);
  const [tab, setTab] = useState<"invoices" | "sales" | "payments" | "expenses">("invoices");
  const [modal, setModal] = useState<"sale" | "payment" | "expense" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Forms
  const [customerId, setCustomerId] = useState("");
  const [productId, setProductId] = useState("");
  const [saleQty, setSaleQty] = useState("2");
  const [payInvoiceId, setPayInvoiceId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("M-Pesa Paybill");
  const [expCat, setExpCat] = useState("Truck fuel");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expPayee, setExpPayee] = useState("");

  const loadData = useCallback(async () => {
    const res = await fetch("/api/finance");
    if (res.ok) {
      const d: FinanceData = await res.json();
      setData(d);
      if (!customerId && d.lookups?.customers?.[0]) setCustomerId(String(d.lookups.customers[0].id));
      if (!productId && d.lookups?.products?.[0]) setProductId(String(d.lookups.products[0].id));
    }
  }, [customerId, productId]);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  async function handleSale(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_SALE",
        customerId: Number(customerId),
        productId: Number(productId),
        quantity: Number(saleQty),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: d.error });
      return;
    }
    setFeedback({ type: "ok", msg: `Sale ${d.sale.sale_ref} & Invoice ${d.sale.invoice_number} created.` });
    setModal(null);
    loadData();
  }

  async function handlePayment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        invoiceId: payInvoiceId ? Number(payInvoiceId) : null,
        amountKes: Number(payAmount),
        method: payMethod,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: d.error });
      return;
    }
    setFeedback({ type: "ok", msg: `Payment ${d.payment.payment_ref} (${formatKES(d.payment.amount_kes)}) recorded.` });
    setModal(null);
    setPayAmount("");
    loadData();
  }

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_EXPENSE",
        category: expCat,
        description: expDesc,
        amountKes: Number(expAmount),
        payee: expPayee,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: d.error });
      return;
    }
    setFeedback({ type: "ok", msg: `Expense ${d.expense.expense_ref} recorded.` });
    setModal(null);
    setExpDesc("");
    setExpAmount("");
    loadData();
  }

  if (!data) return <div className="p-8 text-center text-sm text-gray-500">Loading financial ledger...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {data.roleScoped ? "My Invoices & Payment History" : "Financial Management & P&L"}
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Currency: Kenyan Shilling (KES) • Net Profit = Total Revenue - Total Expenditure
          </p>
        </div>

        {!data.roleScoped && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                exportToExcel("twende-green-financials", "Invoices", data.invoices)
              }
              className="px-3 py-2 rounded-xl bg-white border border-gray-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Excel
            </button>
            <button
              onClick={() =>
                exportTableToPDF({
                  filename: "twende-green-pnl-invoices",
                  title: "Financial Invoices & Balances (KES)",
                  columns: ["Invoice #", "Customer", "Product", "Amount", "Paid", "Balance", "Status"],
                  rows: data.invoices.map((i) => [
                    i.invoice_number,
                    i.customer_name,
                    i.product_name,
                    formatKES(i.amount_kes),
                    formatKES(i.paid_kes),
                    formatKES(i.balance_kes),
                    i.status,
                  ]),
                })
              }
              className="px-3 py-2 rounded-xl bg-white border border-gray-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-red-600" /> PDF
            </button>
            <button
              onClick={() => setModal("expense")}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Log Expense
            </button>
            <button
              onClick={() => setModal("sale")}
              className="px-3.5 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New Sale &amp; Invoice
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* P&L Summary Cards */}
      {!data.roleScoped && data.summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
            <p className="text-xs text-gray-500">Total Revenue Collected</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">{formatKES(data.summary.total_revenue_kes)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
            <p className="text-xs text-gray-500">Total Expenditure</p>
            <p className="text-xl font-bold text-red-700 mt-1">{formatKES(data.summary.total_expenses_kes)}</p>
          </div>
          <div className="bg-green-950 text-white rounded-2xl p-4 shadow-sm">
            <p className="text-xs text-emerald-300">Net Profit (Revenue - Expenditure)</p>
            <p className="text-xl font-bold mt-1">{formatKES(data.summary.net_profit_kes)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
            <p className="text-xs text-gray-500">Outstanding Receivables</p>
            <p className="text-xl font-bold text-amber-700 mt-1">{formatKES(data.summary.total_outstanding_kes)}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      {!data.roleScoped && (
        <div className="flex flex-wrap gap-2">
          {[
            { id: "invoices", label: `Invoices (${data.invoices.length})` },
            { id: "sales", label: `Sales Orders (${data.sales.length})` },
            { id: "payments", label: `Revenue & Payments (${data.payments.length})` },
            { id: "expenses", label: `Expenditures (${data.expenses.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                tab === t.id ? "bg-green-900 text-white" : "bg-white border border-gray-200 text-gray-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Invoices Table */}
      {(tab === "invoices" || data.roleScoped) && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
                <tr>
                  <th className="text-left p-3.5">Invoice #</th>
                  <th className="text-left p-3.5">Customer &amp; Item</th>
                  <th className="text-left p-3.5">Issued</th>
                  <th className="text-right p-3.5">Total</th>
                  <th className="text-right p-3.5">Paid</th>
                  <th className="text-right p-3.5">Balance</th>
                  <th className="text-left p-3.5">Status</th>
                  <th className="text-right p-3.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="p-3.5 font-mono text-xs font-bold text-green-900">{inv.invoice_number}</td>
                    <td className="p-3.5">
                      <p className="font-semibold text-gray-900">{inv.customer_name}</p>
                      <p className="text-xs text-gray-500">{inv.product_name} (Qty: {inv.quantity})</p>
                    </td>
                    <td className="p-3.5 text-xs text-gray-600">{formatDateKE(inv.issued_date)}</td>
                    <td className="p-3.5 text-right font-semibold">{formatKES(inv.amount_kes)}</td>
                    <td className="p-3.5 text-right text-emerald-700">{formatKES(inv.paid_kes)}</td>
                    <td className="p-3.5 text-right font-bold text-amber-700">{formatKES(inv.balance_kes)}</td>
                    <td className="p-3.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          inv.status === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : inv.status === "PARTIAL"
                            ? "bg-sky-100 text-sky-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!data.roleScoped && inv.balance_kes > 0 && (
                          <button
                            onClick={() => {
                              setPayInvoiceId(String(inv.id));
                              setPayAmount(String(inv.balance_kes));
                              setModal("payment");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Pay
                          </button>
                        )}
                        <button
                          onClick={() => exportInvoicePDF(inv)}
                          title="Download PDF Invoice"
                          className="p-1.5 rounded-lg border border-gray-200 hover:bg-slate-100"
                        >
                          <Printer className="w-4 h-4 text-gray-700" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sales Table */}
      {!data.roleScoped && tab === "sales" && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">Sale Ref</th>
                <th className="text-left p-3">Customer</th>
                <th className="text-left p-3">Product</th>
                <th className="text-right p-3">Qty</th>
                <th className="text-right p-3">Total (KES)</th>
                <th className="text-left p-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.sales.map((s) => (
                <tr key={String(s.id)}>
                  <td className="p-3 font-mono text-xs font-bold text-green-900">{String(s.sale_ref)}</td>
                  <td className="p-3 font-medium">{String(s.customer_name)}</td>
                  <td className="p-3">{String(s.product_name)}</td>
                  <td className="p-3 text-right">{String(s.quantity)}</td>
                  <td className="p-3 text-right font-bold">{formatKES(Number(s.total_amount_kes))}</td>
                  <td className="p-3 text-xs text-gray-600">{formatDateKE(String(s.sale_date))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payments Table */}
      {!data.roleScoped && tab === "payments" && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">Payment Ref</th>
                <th className="text-left p-3">Category &amp; Customer</th>
                <th className="text-left p-3">Method</th>
                <th className="text-right p-3">Amount (KES)</th>
                <th className="text-left p-3">Date</th>
                <th className="text-left p-3">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.payments.map((p) => (
                <tr key={String(p.id)}>
                  <td className="p-3 font-mono text-xs font-bold text-green-900">{String(p.payment_ref)}</td>
                  <td className="p-3">
                    <p className="font-medium">{String(p.category)}</p>
                    <p className="text-xs text-gray-500">{String(p.customer_name || p.notes || "—")}</p>
                  </td>
                  <td className="p-3 text-xs">{String(p.method)}</td>
                  <td className="p-3 text-right font-bold text-emerald-700">{formatKES(Number(p.amount_kes))}</td>
                  <td className="p-3 text-xs text-gray-600">{formatDateKE(String(p.payment_date))}</td>
                  <td className="p-3 text-xs">{String(p.responsible_user)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Expenses Table */}
      {!data.roleScoped && tab === "expenses" && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">Ref</th>
                <th className="text-left p-3">Category</th>
                <th className="text-left p-3">Description &amp; Payee</th>
                <th className="text-right p-3">Amount (KES)</th>
                <th className="text-left p-3">Date</th>
                <th className="text-left p-3">Approved By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.expenses.map((ex) => (
                <tr key={String(ex.id)}>
                  <td className="p-3 font-mono text-xs font-bold text-green-900">{String(ex.expense_ref)}</td>
                  <td className="p-3 text-xs font-semibold">{String(ex.category)}</td>
                  <td className="p-3 text-xs">
                    <p className="font-medium text-gray-900">{String(ex.description)}</p>
                    <p className="text-gray-500">Payee: {String(ex.payee || "—")}</p>
                  </td>
                  <td className="p-3 text-right font-bold text-red-700">{formatKES(Number(ex.amount_kes))}</td>
                  <td className="p-3 text-xs text-gray-600">{formatDateKE(String(ex.expense_date))}</td>
                  <td className="p-3 text-xs">{String(ex.responsible_user)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Sale Modal */}
      {modal === "sale" && data.lookups && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSale} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Create Sale &amp; Generate Invoice</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Customer</label>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {data.lookups.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Product</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {data.lookups.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatKES(p.selling_price_kes)} ({p.quantity_available} avail)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quantity</label>
              <input type="number" min="1" required value={saleQty} onChange={(e) => setSaleQty(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Confirm Sale &amp; Issue Invoice
            </button>
          </form>
        </div>
      )}

      {/* Payment Modal */}
      {modal === "payment" && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handlePayment} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Record Customer Payment</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Amount (KES)</label>
              <input type="number" step="0.01" min="1" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="M-Pesa Paybill">M-Pesa Paybill</option>
                <option value="Bank EFT">Bank EFT / RTGS</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
              Record Payment
            </button>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {modal === "expense" && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleExpense} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Record Operational Expenditure</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Expense Category</label>
              <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="e.g. Diesel refill for KDK 412M" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Amount (KES)</label>
                <input type="number" step="0.01" min="1" required value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Payee</label>
                <input required value={expPayee} onChange={(e) => setExpPayee(e.target.value)} placeholder="Vendor / Staff" className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white text-sm font-semibold">
              Save Expense
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
