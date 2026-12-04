"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Printer,
  FileSpreadsheet,
  FileText,
  Scale,
  X,
} from "lucide-react";
import { formatDateTimeKE, formatKg } from "@/lib/format";
import { exportToExcel, exportTableToPDF, exportCollectionReceiptPDF } from "@/lib/export";

interface CollectionRecord {
  id: number;
  transaction_ref: string;
  collection_datetime: string;
  agency_id: number;
  agency_name: string;
  truck_id: number;
  truck_reg: string;
  driver_name: string;
  driver_ref: string;
  location_name: string;
  supplier_name: string;
  plastic_category_code: string;
  category_name: string;
  gross_weight_kg: number;
  tare_weight_kg: number;
  net_weight_kg: number;
  unit: string;
  notes: string | null;
  receiving_officer: string;
  status: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED";
  is_sample: number;
}

interface Lookups {
  agencies: Array<{ id: number; name: string }>;
  trucks: Array<{
    id: number;
    registration_number: string;
    agency_id: number;
    driver_name: string | null;
    driver_ref: string | null;
  }>;
  locations: Array<{ id: number; name: string; county: string }>;
  suppliers: Array<{ id: number; name: string }>;
  categories: Array<{ code: string; name: string; recyclable: number }>;
}

export default function WasteCollectionPage() {
  const [records, setRecords] = useState<CollectionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Form state
  const [agencyId, setAgencyId] = useState("");
  const [truckId, setTruckId] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverRef, setDriverRef] = useState("");
  const [locationId, setLocationId] = useState("");
  const [locationName, setLocationName] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [plasticCategoryCode, setPlasticCategoryCode] = useState("HDPE");
  const [grossWeightKg, setGrossWeightKg] = useState("2500");
  const [tareWeightKg, setTareWeightKg] = useState("350");
  const [receivingOfficer, setReceivingOfficer] = useState("Grace Muthoni");
  const [notes, setNotes] = useState("");

  const netWeight = Math.max(0, (Number(grossWeightKg) || 0) - (Number(tareWeightKg) || 0));

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: "12" });
    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    if (catFilter) params.set("category", catFilter);

    const res = await fetch(`/api/collections?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setRecords(data.records);
      setTotal(data.total);
      setLookups(data.lookups);
      if (!agencyId && data.lookups?.agencies?.[0]) {
        setAgencyId(String(data.lookups.agencies[0].id));
      }
      if (!truckId && data.lookups?.trucks?.[0]) {
        const t = data.lookups.trucks[0];
        setTruckId(String(t.id));
        setDriverName(t.driver_name || "");
        setDriverRef(t.driver_ref || "");
      }
      if (!locationName && data.lookups?.locations?.[0]) {
        setLocationId(String(data.lookups.locations[0].id));
        setLocationName(data.lookups.locations[0].name);
      }
      if (!supplierName && data.lookups?.suppliers?.[0]) {
        setSupplierName(data.lookups.suppliers[0].name);
      }
    }
    setLoading(false);
  }, [page, search, statusFilter, catFilter, agencyId, truckId, locationName, supplierName]);

  useEffect(() => {
    fetchRecords();
    const h = () => fetchRecords();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [fetchRecords]);

  function onTruckChange(idStr: string) {
    setTruckId(idStr);
    const t = lookups?.trucks.find((tr) => String(tr.id) === idStr);
    if (t) {
      setAgencyId(String(t.agency_id));
      if (t.driver_name) setDriverName(t.driver_name);
      if (t.driver_ref) setDriverRef(t.driver_ref);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agencyId: Number(agencyId),
        truckId: Number(truckId),
        driverName,
        driverRef,
        locationId: locationId ? Number(locationId) : null,
        locationName,
        supplierName,
        plasticCategoryCode,
        grossWeightKg: Number(grossWeightKg),
        tareWeightKg: Number(tareWeightKg),
        receivingOfficer,
        notes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to register collection." });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Registered ${data.collection.transaction_ref} (${data.collection.net_weight_kg} kg). Awaiting verification.`,
    });
    setShowModal(false);
    setNotes("");
    fetchRecords();
  }

  async function handleVerify(id: number, action: "VERIFY" | "REJECT") {
    const res = await fetch(`/api/collections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Action failed." });
      return;
    }
    setFeedback({
      type: "ok",
      msg:
        action === "VERIFY"
          ? `Delivery ${data.result.transaction_ref} VERIFIED. Raw material inventory automatically incremented!`
          : `Delivery ${data.result.transaction_ref} marked REJECTED.`,
    });
    fetchRecords();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Waste Collection Management</h1>
          <p className="text-xs text-gray-500 mt-1">
            Weighbridge intake, truck delivery tracking, and automatic raw-material inventory verification
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              exportToExcel(
                "twende-green-collections",
                "Collections",
                records.map((r) => ({
                  Reference: r.transaction_ref,
                  DateTime: formatDateTimeKE(r.collection_datetime),
                  Agency: r.agency_name,
                  Truck: r.truck_reg,
                  Driver: r.driver_name,
                  Location: r.location_name,
                  Supplier: r.supplier_name,
                  Category: r.plastic_category_code,
                  GrossKg: r.gross_weight_kg,
                  TareKg: r.tare_weight_kg,
                  NetKg: r.net_weight_kg,
                  Status: r.status,
                }))
              )
            }
            className="px-3 py-2 rounded-xl bg-white border border-gray-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Export Excel
          </button>
          <button
            onClick={() =>
              exportTableToPDF({
                filename: "twende-green-collections",
                title: "Waste Collection Transactions",
                columns: ["Ref", "Date", "Truck", "Location", "Category", "Net (kg)", "Status"],
                rows: records.map((r) => [
                  r.transaction_ref,
                  formatDateTimeKE(r.collection_datetime),
                  r.truck_reg,
                  r.location_name,
                  r.plastic_category_code,
                  r.net_weight_kg,
                  r.status,
                ]),
              })
            }
            className="px-3 py-2 rounded-xl bg-white border border-gray-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-red-600" /> Export PDF
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Register Collection
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search ref, truck plate, driver, location, supplier..."
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-xl text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select
          value={catFilter}
          onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
        >
          <option value="">All Categories</option>
          {(lookups?.categories ?? []).map((c) => (
            <option key={c.code} value={c.code}>{c.code}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b border-gray-200">
              <tr>
                <th className="text-left p-3.5">Transaction Ref</th>
                <th className="text-left p-3.5">Date &amp; Time (EAT)</th>
                <th className="text-left p-3.5">Truck &amp; Driver</th>
                <th className="text-left p-3.5">Location &amp; Supplier</th>
                <th className="text-left p-3.5">Category</th>
                <th className="text-right p-3.5">Gross / Tare</th>
                <th className="text-right p-3.5">Net Weight</th>
                <th className="text-left p-3.5">Status</th>
                <th className="text-right p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && records.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-gray-500">Loading collection records...</td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-gray-500">No collection transactions match your filters.</td></tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5">
                      <span className="font-mono text-xs font-semibold text-green-900">{r.transaction_ref}</span>
                      {r.is_sample === 1 && (
                        <span className="block text-[10px] text-amber-700">Sample</span>
                      )}
                    </td>
                    <td className="p-3.5 text-xs text-gray-600">{formatDateTimeKE(r.collection_datetime)}</td>
                    <td className="p-3.5">
                      <p className="font-semibold text-gray-900">{r.truck_reg}</p>
                      <p className="text-xs text-gray-500">{r.driver_name} ({r.driver_ref})</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-medium text-gray-900">{r.location_name}</p>
                      <p className="text-xs text-gray-500">{r.supplier_name}</p>
                    </td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-gray-800 text-xs font-semibold">
                        {r.plastic_category_code}
                      </span>
                    </td>
                    <td className="p-3.5 text-right text-xs text-gray-500">
                      {r.gross_weight_kg.toLocaleString()} / {r.tare_weight_kg.toLocaleString()} kg
                    </td>
                    <td className="p-3.5 text-right font-bold text-green-900">
                      {formatKg(r.net_weight_kg)}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          r.status === "VERIFIED"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.status === "PENDING_VERIFICATION"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {r.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {r.status === "PENDING_VERIFICATION" && (
                          <>
                            <button
                              onClick={() => handleVerify(r.id, "VERIFY")}
                              title="Verify Delivery & Credit Inventory"
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                            </button>
                            <button
                              onClick={() => handleVerify(r.id, "REJECT")}
                              title="Reject Delivery"
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => exportCollectionReceiptPDF(r)}
                          title="Download PDF Weighbridge Receipt"
                          className="p-1.5 rounded-lg border border-gray-200 hover:bg-slate-100 text-gray-700"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="p-3.5 border-t border-gray-200 flex items-center justify-between text-xs text-gray-600">
          <span>Showing {records.length} of {total} records</span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded-lg border border-gray-300 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={page * 12 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-gray-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Registration Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 pb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-700" />
                <h2 className="font-bold text-lg text-gray-900">Register Waste Collection Delivery</h2>
              </div>
              <button onClick={() => setShowModal(false)}><X className="w-5 h-5 text-gray-500" /></button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Collection Agency</label>
                  <select
                    required
                    value={agencyId}
                    onChange={(e) => setAgencyId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
                  >
                    {(lookups?.agencies ?? []).map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Truck Registration</label>
                  <select
                    required
                    value={truckId}
                    onChange={(e) => onTruckChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
                  >
                    {(lookups?.trucks ?? []).map((t) => (
                      <option key={t.id} value={t.id}>{t.registration_number}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Driver Name</label>
                  <input
                    required
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Driver ID / Reference</label>
                  <input
                    required
                    value={driverRef}
                    onChange={(e) => setDriverRef(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Collection Location</label>
                  <select
                    value={locationId}
                    onChange={(e) => {
                      setLocationId(e.target.value);
                      const loc = lookups?.locations.find((l) => String(l.id) === e.target.value);
                      if (loc) setLocationName(loc.name);
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
                  >
                    {(lookups?.locations ?? []).map((l) => (
                      <option key={l.id} value={l.id}>{l.name} ({l.county})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Waste Supplier / Source</label>
                  <input
                    required
                    list="suppliers-list"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                  <datalist id="suppliers-list">
                    {(lookups?.suppliers ?? []).map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3 bg-emerald-50/70 p-4 rounded-xl border border-emerald-200">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Plastic Category</label>
                  <select
                    value={plasticCategoryCode}
                    onChange={(e) => setPlasticCategoryCode(e.target.value)}
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    {(lookups?.categories ?? []).map((c) => (
                      <option key={c.code} value={c.code}>{c.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Gross Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    required
                    value={grossWeightKg}
                    onChange={(e) => setGrossWeightKg(e.target.value)}
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tare Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={tareWeightKg}
                    onChange={(e) => setTareWeightKg(e.target.value)}
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 mb-1">Net Weight (Auto)</label>
                  <div className="px-3 py-2 bg-green-900 text-white font-bold rounded-lg text-sm text-center">
                    {netWeight.toLocaleString()} kg
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Receiving Officer</label>
                  <input
                    required
                    value={receivingOfficer}
                    onChange={(e) => setReceivingOfficer(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Collection Notes</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Baled HDPE, low moisture..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-sm font-semibold"
                >
                  Save Collection Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
