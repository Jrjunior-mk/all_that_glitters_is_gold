"use client";

import { useEffect, useState, useCallback } from "react";
import { Boxes, AlertTriangle, Plus, FileSpreadsheet, FileText, X } from "lucide-react";
import { formatDateTimeKE, formatKES, formatKg } from "@/lib/format";
import { exportToExcel, exportTableToPDF } from "@/lib/export";

interface InventoryItem {
  id: number;
  plastic_category_code: string;
  category_name: string;
  recyclable: number;
  configurable_note: string | null;
  opening_stock_kg: number;
  stock_received_kg: number;
  stock_issued_kg: number;
  current_stock_kg: number;
  low_stock_threshold_kg: number;
  storage_location: string;
  unit_value_kes: number;
  total_valuation_kes: number;
  is_low_stock: number;
}

interface InventoryTx {
  id: number;
  transaction_ref: string;
  plastic_category_code: string;
  category_name: string;
  tx_type: string;
  quantity_received_kg: number;
  quantity_issued_kg: number;
  balance_after_kg: number;
  supplier_name: string;
  agency_name: string;
  batch_ref: string | null;
  storage_location: string;
  processing_status: string;
  responsible_employee: string;
  notes: string;
  tx_datetime: string;
}

export default function InventoryPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<InventoryTx[]>([]);
  const [totals, setTotals] = useState<{ total_stock_kg: number; total_valuation_kes: number }>({
    total_stock_kg: 0,
    total_valuation_kes: 0,
  });
  const [catFilter, setCatFilter] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Adjustment / Loss / Manual tx form
  const [plasticCategoryCode, setPlasticCategoryCode] = useState("HDPE");
  const [txType, setTxType] = useState("LOSS");
  const [quantityKg, setQuantityKg] = useState("50");
  const [storageLocation, setStorageLocation] = useState("Warehouse A - Bay 1");
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    const params = catFilter ? `?category=${encodeURIComponent(catFilter)}` : "";
    const res = await fetch(`/api/inventory${params}`);
    if (res.ok) {
      const data = await res.json();
      setItems(data.items);
      setTransactions(data.transactions);
      setTotals(data.totals);
    }
  }, [catFilter]);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plasticCategoryCode,
        txType,
        quantityKg: Number(quantityKg),
        storageLocation,
        notes,
        authorizedReason: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to update inventory." });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Transaction ${data.result.transaction_ref} recorded. Updated stock: ${data.result.current_stock_kg} kg.`,
    });
    setShowModal(false);
    setNotes("");
    loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Plastic Raw Material Inventory</h1>
          <p className="text-xs text-gray-500 mt-1">
            Formula enforced: Current Stock = Opening + Received - Issued • Negative inventory strictly blocked
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              exportToExcel(
                "twende-green-inventory",
                "InventoryMovements",
                transactions.map((t) => ({
                  Reference: t.transaction_ref,
                  DateTime: formatDateTimeKE(t.tx_datetime),
                  Category: t.plastic_category_code,
                  Type: t.tx_type,
                  ReceivedKg: t.quantity_received_kg,
                  IssuedKg: t.quantity_issued_kg,
                  BalanceAfterKg: t.balance_after_kg,
                  Location: t.storage_location,
                  Employee: t.responsible_employee,
                }))
              )
            }
            className="px-3 py-2 rounded-xl bg-white border border-gray-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Export Excel
          </button>
          <button
            onClick={() =>
              exportTableToPDF({
                filename: "twende-green-inventory-stock",
                title: "Plastic Inventory Valuation & Stock",
                columns: ["Category", "Opening (kg)", "Received (kg)", "Issued (kg)", "Current (kg)", "Valuation (KES)"],
                rows: items.map((i) => [
                  i.plastic_category_code,
                  i.opening_stock_kg,
                  i.stock_received_kg,
                  i.stock_issued_kg,
                  i.current_stock_kg,
                  formatKES(i.total_valuation_kes),
                ]),
              })
            }
            className="px-3 py-2 rounded-xl bg-white border border-gray-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-red-600" /> Export PDF
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Stock Adjustment / Loss
          </button>
        </div>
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

      {/* Summary Banner */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-green-950 text-white rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-emerald-300 font-semibold uppercase">Total Physical Plastic Stock</p>
            <p className="text-3xl font-bold mt-1">{formatKg(totals.total_stock_kg)}</p>
          </div>
          <Boxes className="w-10 h-10 text-emerald-400 opacity-80" />
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-xs text-gray-500 font-semibold uppercase">Estimated Inventory Valuation</p>
            <p className="text-3xl font-bold text-green-900 mt-1">{formatKES(totals.total_valuation_kes)}</p>
          </div>
          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700">
            Live Reconciliation
          </span>
        </div>
      </div>

      {/* Category Stock Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => (
          <div
            key={item.id}
            className={`bg-white rounded-2xl border p-5 shadow-sm space-y-3 ${
              item.is_low_stock ? "border-amber-400 ring-1 ring-amber-200" : "border-gray-200"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-green-900 text-white">
                  {item.plastic_category_code}
                </span>
                <h3 className="font-bold text-gray-900 text-sm mt-2">{item.category_name}</h3>
              </div>
              {item.is_low_stock === 1 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  <AlertTriangle className="w-3 h-3" /> Low Stock
                </span>
              )}
            </div>

            {item.configurable_note && (
              <p className="text-[11px] text-gray-500 bg-slate-50 p-2 rounded-lg border border-gray-100">
                {item.configurable_note}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-2.5 rounded-xl text-xs">
              <div>
                <p className="text-gray-500">Received</p>
                <p className="font-bold text-emerald-700">+{item.stock_received_kg.toLocaleString()} kg</p>
              </div>
              <div>
                <p className="text-gray-500">Issued</p>
                <p className="font-bold text-sky-700">-{item.stock_issued_kg.toLocaleString()} kg</p>
              </div>
              <div>
                <p className="text-gray-500">Current</p>
                <p className="font-bold text-gray-900">{item.current_stock_kg.toLocaleString()} kg</p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-gray-600 pt-1">
              <span className="truncate">{item.storage_location}</span>
              <span className="font-bold text-green-900">{formatKES(item.total_valuation_kes)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Filter & Stock Movement History */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-sm text-gray-900">Stock Movement Audit Trail</h2>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 rounded-xl text-xs bg-white"
          >
            <option value="">All Categories</option>
            <option value="HDPE">HDPE</option>
            <option value="PET">PET</option>
            <option value="HDB">HDB</option>
            <option value="OTHER_RECYCLABLE">OTHER_RECYCLABLE</option>
            <option value="NON_RECYCLABLE">NON_RECYCLABLE</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b border-gray-200">
              <tr>
                <th className="text-left p-3">Ref</th>
                <th className="text-left p-3">Date &amp; Time</th>
                <th className="text-left p-3">Category</th>
                <th className="text-left p-3">Type</th>
                <th className="text-right p-3">In (kg)</th>
                <th className="text-right p-3">Out (kg)</th>
                <th className="text-right p-3">Balance (kg)</th>
                <th className="text-left p-3">Location &amp; Officer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {transactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono text-xs font-semibold text-green-900">{t.transaction_ref}</td>
                  <td className="p-3 text-xs text-gray-600">{formatDateTimeKE(t.tx_datetime)}</td>
                  <td className="p-3 font-semibold text-xs">{t.plastic_category_code}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        t.tx_type === "RECEIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.tx_type === "ISSUE"
                          ? "bg-sky-100 text-sky-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {t.tx_type}
                    </span>
                  </td>
                  <td className="p-3 text-right text-emerald-700 font-semibold">
                    {t.quantity_received_kg > 0 ? `+${t.quantity_received_kg.toLocaleString()}` : "—"}
                  </td>
                  <td className="p-3 text-right text-red-700 font-semibold">
                    {t.quantity_issued_kg > 0 ? `-${t.quantity_issued_kg.toLocaleString()}` : "—"}
                  </td>
                  <td className="p-3 text-right font-bold">{t.balance_after_kg.toLocaleString()}</td>
                  <td className="p-3 text-xs">
                    <p className="font-medium text-gray-800">{t.storage_location}</p>
                    <p className="text-gray-500">{t.responsible_employee} • {t.notes}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjustment Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Authorized Stock Reconciliation / Loss</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Material Category</label>
              <select value={plasticCategoryCode} onChange={(e) => setPlasticCategoryCode(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {items.map((i) => (
                  <option key={i.plastic_category_code} value={i.plastic_category_code}>
                    {i.plastic_category_code} (Avail: {i.current_stock_kg} kg)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Transaction Type</label>
              <select value={txType} onChange={(e) => setTxType(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="LOSS">Waste Loss / Contaminated Reject (Deduct)</option>
                <option value="ADJUSTMENT">Authorized Reconciliation Adjustment (Deduct)</option>
                <option value="RECEIVE">Manual Stock Intake (Add)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quantity (kg)</label>
              <input type="number" step="0.1" min="0.1" required value={quantityKg} onChange={(e) => setQuantityKg(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Storage Location</label>
              <input required value={storageLocation} onChange={(e) => setStorageLocation(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Reason / Audit Notes</label>
              <input required value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Moisture loss / physical count variance" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Execute Inventory Transaction
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
