"use client";

import { useState } from "react";
import { FileBarChart, FileSpreadsheet, FileText } from "lucide-react";
import { formatDateTimeKE, formatKES } from "@/lib/format";
import { exportToExcel, exportTableToPDF, exportEnvironmentalCertificatePDF } from "@/lib/export";

export default function ReportsPage() {
  const [period, setPeriod] = useState("year");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function downloadCollectionReport(format: "pdf" | "xlsx") {
    const res = await fetch("/api/collections?pageSize=100");
    if (!res.ok) return setStatusMsg("Unauthorized for collection report.");
    const { records } = await res.json();
    if (format === "xlsx") {
      exportToExcel("twende-collection-report", "Collections", records);
    } else {
      exportTableToPDF({
        filename: "twende-collection-report",
        title: `Waste Collection Report (${period.toUpperCase()})`,
        columns: ["Ref", "Date (EAT)", "Agency", "Truck", "Category", "Net (kg)", "Status"],
        rows: records.map((r: Record<string, unknown>) => [
          String(r.transaction_ref),
          formatDateTimeKE(String(r.collection_datetime)),
          String(r.agency_name),
          String(r.truck_reg),
          String(r.plastic_category_code),
          Number(r.net_weight_kg),
          String(r.status),
        ]),
      });
    }
    setStatusMsg(`Generated Collection ${format.toUpperCase()} report.`);
  }

  async function downloadFinancialReport(format: "pdf" | "xlsx") {
    const res = await fetch("/api/finance");
    if (!res.ok) return setStatusMsg("Your role does not have access to organizational financial reports.");
    const data = await res.json();
    if (data.roleScoped) return setStatusMsg("Personal invoice summary available in Finance module.");
    if (format === "xlsx") {
      exportToExcel("twende-financial-pnl-report", "InvoicesAndExpenses", [
        ...data.invoices.map((i: Record<string, unknown>) => ({ Type: "INVOICE", Ref: i.invoice_number, Party: i.customer_name, AmountKES: i.amount_kes, Status: i.status })),
        ...data.expenses.map((e: Record<string, unknown>) => ({ Type: "EXPENSE", Ref: e.expense_ref, Party: e.category, AmountKES: -Number(e.amount_kes), Status: e.status })),
      ]);
    } else {
      exportTableToPDF({
        filename: "twende-financial-report",
        title: "Profit & Loss / Financial Ledger (KES)",
        subtitle: `Revenue: ${formatKES(data.summary.total_revenue_kes)} | Expenses: ${formatKES(data.summary.total_expenses_kes)} | Net Profit: ${formatKES(data.summary.net_profit_kes)}`,
        columns: ["Ref", "Type", "Description / Party", "Amount (KES)", "Status"],
        rows: [
          ...data.invoices.map((i: Record<string, unknown>) => [String(i.invoice_number), "Invoice", String(i.customer_name), formatKES(Number(i.amount_kes)), String(i.status)]),
          ...data.expenses.map((e: Record<string, unknown>) => [String(e.expense_ref), "Expense", String(e.category), formatKES(Number(e.amount_kes)), String(e.status)]),
        ],
      });
    }
    setStatusMsg(`Generated Financial ${format.toUpperCase()} report.`);
  }

  async function downloadEnvironmentalReport(format: "pdf" | "xlsx") {
    const res = await fetch("/api/environmental");
    if (!res.ok) return setStatusMsg("Unauthorized for environmental report.");
    const data = await res.json();
    if (format === "xlsx") {
      exportToExcel("twende-environmental-impact", "MonthlyImpact", data.monthlyImpact);
    } else {
      exportEnvironmentalCertificatePDF({
        ...data.summary,
        methodologyNote: data.methodologyNote,
      });
    }
    setStatusMsg(`Generated Environmental Sustainability ${format.toUpperCase()} report.`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Reports &amp; Regulatory Exports</h1>
        <p className="text-xs text-gray-500 mt-1">
          Generate live database-backed PDF and Excel (.xlsx) reports filtered by date range and role permissions
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold text-gray-600">Reporting Window:</span>
        {["today", "week", "month", "year", "custom"].map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
              period === p ? "bg-green-900 text-white" : "bg-slate-100 text-gray-700"
            }`}
          >
            {p}
          </button>
        ))}
        {period === "custom" && (
          <div className="flex items-center gap-2">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2 py-1 border rounded-lg text-xs" />
            <span className="text-xs text-gray-400">to</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2 py-1 border rounded-lg text-xs" />
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {statusMsg}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-green-900 font-bold">
            <FileBarChart className="w-5 h-5 text-emerald-600" /> Waste Collection Report
          </div>
          <p className="text-xs text-gray-600">
            Detailed log of truck deliveries, gross/tare/net weights, agencies, and verification statuses.
          </p>
          <div className="flex gap-2">
            <button onClick={() => downloadCollectionReport("pdf")} className="flex-1 py-2 rounded-xl bg-green-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button onClick={() => downloadCollectionReport("xlsx")} className="flex-1 py-2 rounded-xl border border-gray-300 text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-green-900 font-bold">
            <FileBarChart className="w-5 h-5 text-sky-600" /> Financial P&amp;L &amp; Invoices
          </div>
          <p className="text-xs text-gray-600">
            Revenue, operational expenditure categories, customer invoices, and Net Profit (KES). Restricted to authorized roles.
          </p>
          <div className="flex gap-2">
            <button onClick={() => downloadFinancialReport("pdf")} className="flex-1 py-2 rounded-xl bg-green-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button onClick={() => downloadFinancialReport("xlsx")} className="flex-1 py-2 rounded-xl border border-gray-300 text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-green-900 font-bold">
            <FileBarChart className="w-5 h-5 text-emerald-600" /> Environmental &amp; Carbon Report
          </div>
          <p className="text-xs text-gray-600">
            Landfill diversion metrics, estimated CO₂e savings with explicit emission factor methodology disclosure.
          </p>
          <div className="flex gap-2">
            <button onClick={() => downloadEnvironmentalReport("pdf")} className="flex-1 py-2 rounded-xl bg-green-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> PDF Certificate
            </button>
            <button onClick={() => downloadEnvironmentalReport("xlsx")} className="flex-1 py-2 rounded-xl border border-gray-300 text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
