"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, ArrowRight, CheckCircle2, AlertCircle, X, Layers } from "lucide-react";
import { formatDateTimeKE, formatKg } from "@/lib/format";

export type FocusStage = "SORTING" | "SHREDDING" | "CLEANING" | "PRESS_MOULDING";

interface BatchRow {
  id: number;
  batch_number: string;
  plastic_category_code: string;
  category_name: string;
  source_collection_ref: string | null;
  received_weight_kg: number;
  current_stage: string;
  status: string;
  receiving_officer: string;
  received_at: string;
  completed_at: string | null;
  sort_accepted_kg: number | null;
  sort_rejected_kg: number | null;
  sorting_employee: string | null;
  shredded_weight_kg: number | null;
  shred_loss_kg: number | null;
  shred_machine: string | null;
  clean_after_kg: number | null;
  water_consumption_liters: number | null;
  rejected_contaminated_kg: number | null;
  boards_produced: number | null;
  production_batch_number: string | null;
  board_dimensions: string | null;
  thickness_mm: number | null;
}

const STAGE_ORDER = ["RECEIVING", "SORTING", "SHREDDING", "CLEANING", "PRESS_MOULDING", "COMPLETED"];

export default function RecyclingWorkflowView({ focusStage }: { focusStage: FocusStage }) {
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [boards, setBoards] = useState<Array<{ id: number; production_batch_number: string; plastic_category_code: string; dimensions: string; thickness_mm: number; quantity_produced: number; quantity_available: number; weight_per_board_kg: number }>>([]);
  const [inventory, setInventory] = useState<Array<{ plastic_category_code: string; current_stock_kg: number }>>([]);
  const [verifiedCollections, setVerifiedCollections] = useState<Array<{ transaction_ref: string; plastic_category_code: string; net_weight_kg: number }>>([]);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Start new batch modal (Stage 1: Receiving)
  const [showNewBatch, setShowNewBatch] = useState(false);
  const [newCategory, setNewCategory] = useState("HDPE");
  const [newWeightKg, setNewWeightKg] = useState("500");
  const [sourceRef, setSourceRef] = useState("");

  // Active stage modal
  const [activeBatch, setActiveBatch] = useState<BatchRow | null>(null);
  const [qtyAccepted, setQtyAccepted] = useState("");
  const [qtyRejected, setQtyRejected] = useState("20");
  const [employeeName, setEmployeeName] = useState("Rose Atieno");
  const [machineId, setMachineId] = useState("SHR-NRB-01");
  const [durationMin, setDurationMin] = useState("150");
  const [outputWeight, setOutputWeight] = useState("");
  const [waterLiters, setWaterLiters] = useState("900");
  const [energyKwh, setEnergyKwh] = useState("280");
  const [boardsCount, setBoardsCount] = useState("35");
  const [dimensions, setDimensions] = useState("2400mm x 1200mm");
  const [thicknessMm, setThicknessMm] = useState("18");

  const loadData = useCallback(async () => {
    const res = await fetch("/api/production/batches");
    if (res.ok) {
      const data = await res.json();
      setBatches(data.batches);
      setBoards(data.boards);
      setInventory(data.inventory);
      setVerifiedCollections(data.verifiedCollections);
    }
  }, []);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  async function handleStartBatch(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/production/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plasticCategoryCode: newCategory,
        weightKg: Number(newWeightKg),
        sourceCollectionRef: sourceRef,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to start batch." });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Batch ${data.batch.batch_number} started! Inventory deducted (${data.batch.remaining_stock_kg} kg remaining).`,
    });
    setShowNewBatch(false);
    loadData();
  }

  function openStageModal(b: BatchRow) {
    setActiveBatch(b);
    if (b.current_stage === "SORTING") {
      setQtyAccepted(String(Math.max(1, Math.round(b.received_weight_kg * 0.95))));
      setQtyRejected(String(Math.round(b.received_weight_kg * 0.05)));
      setEmployeeName("Rose Atieno");
    } else if (b.current_stage === "SHREDDING") {
      const inp = b.sort_accepted_kg ?? b.received_weight_kg;
      setOutputWeight(String(Math.round(inp * 0.98)));
      setMachineId("SHR-NRB-01");
      setEmployeeName("Peter Kariuki");
    } else if (b.current_stage === "CLEANING") {
      const inp = b.shredded_weight_kg ?? b.received_weight_kg;
      setOutputWeight(String(Math.round(inp * 0.97)));
    } else if (b.current_stage === "PRESS_MOULDING") {
      const inp = b.clean_after_kg ?? b.received_weight_kg;
      setMachineId("PM-HYD-01");
      setEmployeeName("Dennis Kipkemoi");
      setBoardsCount(String(Math.max(1, Math.floor(inp / 27.5))));
    }
  }

  async function submitStage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBatch) return;
    setFeedback(null);

    const payload: Record<string, unknown> = {
      batchId: activeBatch.id,
      stage: activeBatch.current_stage,
    };

    if (activeBatch.current_stage === "SORTING") {
      payload.quantityReceivedKg = activeBatch.received_weight_kg;
      payload.quantitySortedKg = activeBatch.received_weight_kg;
      payload.quantityAcceptedKg = Number(qtyAccepted);
      payload.quantityRejectedKg = Number(qtyRejected);
      payload.sortingEmployee = employeeName;
    } else if (activeBatch.current_stage === "SHREDDING") {
      payload.shreddedWeightKg = Number(outputWeight);
      payload.machineId = machineId;
      payload.operatorName = employeeName;
      payload.durationMinutes = Number(durationMin);
    } else if (activeBatch.current_stage === "CLEANING") {
      payload.weightAfterKg = Number(outputWeight);
      payload.waterConsumptionLiters = Number(waterLiters);
      payload.durationMinutes = Number(durationMin);
    } else if (activeBatch.current_stage === "PRESS_MOULDING") {
      payload.machineId = machineId;
      payload.operatorName = employeeName;
      payload.durationMinutes = Number(durationMin);
      payload.energyKwh = Number(energyKwh);
      payload.boardsProduced = Number(boardsCount);
      payload.boardDimensions = dimensions;
      payload.thicknessMm = Number(thicknessMm);
    }

    const res = await fetch("/api/production/stages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Stage execution failed." });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Batch ${data.result.batch_number} completed ${activeBatch.current_stage} → moved to ${data.result.nextStage}.`,
    });
    setActiveBatch(null);
    loadData();
  }

  const stageTitle =
    focusStage === "SORTING"
      ? "Stage 1 & 2: Receiving & Plastic Sorting"
      : focusStage === "SHREDDING"
      ? "Stage 3: Shredding Operations"
      : focusStage === "CLEANING"
      ? "Stage 4: Washing & Cleaning"
      : "Stage 5: Press Moulding & Recycled Boards";

  const stageBatches = batches.filter(
    (b) => b.current_stage === focusStage && b.status === "IN_PROGRESS"
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{stageTitle}</h1>
          <p className="text-xs text-gray-500 mt-1">
            Sequential pipeline enforced: Receiving → Sorting → Shredding → Cleaning → Press Moulding → Boards
          </p>
        </div>
        <button
          onClick={() => setShowNewBatch(true)}
          className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" /> Issue Material &amp; Start Batch
        </button>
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

      {/* Pipeline Stage Stepper */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm overflow-x-auto">
        <div className="flex items-center justify-between min-w-[650px] gap-2">
          {STAGE_ORDER.map((st, idx) => {
            const count = batches.filter((b) => b.current_stage === st).length;
            const isFocus = st === focusStage;
            return (
              <div key={st} className="flex items-center gap-2 flex-1">
                <div
                  className={`flex-1 p-3 rounded-xl border text-center ${
                    isFocus
                      ? "bg-green-900 text-white border-green-900"
                      : "bg-slate-50 text-gray-700 border-gray-200"
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase opacity-80">Step {idx + 1}</p>
                  <p className="text-xs font-bold mt-0.5">{st.replace("_", " ")}</p>
                  <p className="text-[11px] mt-1 font-semibold">{count} batches</p>
                </div>
                {idx < STAGE_ORDER.length - 1 && <ArrowRight className="w-4 h-4 text-gray-400 shrink-0" />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Batches Ready for THIS Stage */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="font-bold text-sm text-gray-900">
            Active Batches Ready for {focusStage.replace("_", " ")} ({stageBatches.length})
          </h2>
        </div>

        {stageBatches.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No batches are currently waiting at {focusStage.replace("_", " ")}. Issue raw plastic from inventory or advance an earlier batch.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {stageBatches.map((b) => (
              <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-green-900">{b.batch_number}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                      {b.plastic_category_code}
                    </span>
                    <span className="text-xs text-gray-500">Started {formatDateTimeKE(b.received_at)}</span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1">
                    Input Weight: <strong>{formatKg(b.received_weight_kg)}</strong>
                    {b.sort_accepted_kg ? ` • Sorted Accepted: ${formatKg(b.sort_accepted_kg)}` : ""}
                    {b.shredded_weight_kg ? ` • Shredded: ${formatKg(b.shredded_weight_kg)}` : ""}
                    {b.clean_after_kg ? ` • Cleaned: ${formatKg(b.clean_after_kg)}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => openStageModal(b)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center"
                >
                  <CheckCircle2 className="w-4 h-4" /> Complete {focusStage.replace("_", " ")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recycled Boards Inventory (especially useful in Production / Press Moulding) */}
      {focusStage === "PRESS_MOULDING" && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex items-center gap-2">
            <Layers className="w-4 h-4 text-green-900" />
            <h2 className="font-bold text-sm text-gray-900">Recycled Plastic Boards Inventory</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
                <tr>
                  <th className="text-left p-3">Board Batch #</th>
                  <th className="text-left p-3">Category</th>
                  <th className="text-left p-3">Dimensions &amp; Thickness</th>
                  <th className="text-right p-3">Weight/Board</th>
                  <th className="text-right p-3">Produced</th>
                  <th className="text-right p-3">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {boards.map((bd) => (
                  <tr key={bd.id}>
                    <td className="p-3 font-mono text-xs font-bold text-green-900">{bd.production_batch_number}</td>
                    <td className="p-3 text-xs font-semibold">{bd.plastic_category_code}</td>
                    <td className="p-3 text-xs">{bd.dimensions} • {bd.thickness_mm} mm</td>
                    <td className="p-3 text-right text-xs">{bd.weight_per_board_kg} kg</td>
                    <td className="p-3 text-right">{bd.quantity_produced}</td>
                    <td className="p-3 text-right font-bold text-emerald-700">{bd.quantity_available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* All Batches Traceability Ledger */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <h2 className="font-bold text-sm text-gray-900">All Recycling Production Batches</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">Batch #</th>
                <th className="text-left p-3">Material</th>
                <th className="text-right p-3">Received</th>
                <th className="text-right p-3">Sorted</th>
                <th className="text-right p-3">Shredded</th>
                <th className="text-right p-3">Cleaned</th>
                <th className="text-right p-3">Boards</th>
                <th className="text-left p-3">Current Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {batches.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono text-xs font-bold text-green-900">{b.batch_number}</td>
                  <td className="p-3 text-xs font-semibold">{b.plastic_category_code}</td>
                  <td className="p-3 text-right text-xs">{b.received_weight_kg} kg</td>
                  <td className="p-3 text-right text-xs">{b.sort_accepted_kg ? `${b.sort_accepted_kg} kg` : "—"}</td>
                  <td className="p-3 text-right text-xs">{b.shredded_weight_kg ? `${b.shredded_weight_kg} kg` : "—"}</td>
                  <td className="p-3 text-right text-xs">{b.clean_after_kg ? `${b.clean_after_kg} kg` : "—"}</td>
                  <td className="p-3 text-right text-xs font-bold">{b.boards_produced ?? "—"}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        b.status === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-800"
                          : b.status === "FAILED"
                          ? "bg-red-100 text-red-800"
                          : "bg-sky-100 text-sky-800"
                      }`}
                    >
                      {b.current_stage}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Start Batch Modal */}
      {showNewBatch && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleStartBatch} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Stage 1: Issue Plastic to Recycling Batch</h3>
              <button type="button" onClick={() => setShowNewBatch(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Recyclable Material Category</label>
              <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {inventory.map((i) => (
                  <option key={i.plastic_category_code} value={i.plastic_category_code}>
                    {i.plastic_category_code} (Available: {i.current_stock_kg.toLocaleString()} kg)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Weight to Issue (kg)</label>
              <input type="number" min="1" step="0.1" required value={newWeightKg} onChange={(e) => setNewWeightKg(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Source Verified Collection Ref (Optional)</label>
              <select value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="">General Warehouse Stock</option>
                {verifiedCollections.map((c) => (
                  <option key={c.transaction_ref} value={c.transaction_ref}>
                    {c.transaction_ref} ({c.plastic_category_code} • {c.net_weight_kg} kg)
                  </option>
                ))}
              </select>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Automatically deducts issued weight from raw material inventory. Issuing more than available stock is blocked.</span>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Issue Stock &amp; Start Batch
            </button>
          </form>
        </div>
      )}

      {/* Stage Execution Modal */}
      {activeBatch && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitStage} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Complete {activeBatch.current_stage.replace("_", " ")} ({activeBatch.batch_number})</h3>
              <button type="button" onClick={() => setActiveBatch(null)}><X className="w-5 h-5" /></button>
            </div>

            {activeBatch.current_stage === "SORTING" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Accepted Weight (kg)</label>
                    <input type="number" step="0.1" required value={qtyAccepted} onChange={(e) => setQtyAccepted(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Rejected Weight (kg)</label>
                    <input type="number" step="0.1" required value={qtyRejected} onChange={(e) => setQtyRejected(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sorting Employee</label>
                  <input required value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
              </>
            )}

            {activeBatch.current_stage === "SHREDDING" && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">Shredded Output Weight (kg)</label>
                  <input type="number" step="0.1" required value={outputWeight} onChange={(e) => setOutputWeight(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Shredder Machine ID</label>
                    <input required value={machineId} onChange={(e) => setMachineId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Duration (mins)</label>
                    <input type="number" required value={durationMin} onChange={(e) => setDurationMin(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Operator</label>
                  <input required value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
              </>
            )}

            {activeBatch.current_stage === "CLEANING" && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">Clean Dried Output Weight (kg)</label>
                  <input type="number" step="0.1" required value={outputWeight} onChange={(e) => setOutputWeight(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Water Consumed (Liters)</label>
                    <input type="number" value={waterLiters} onChange={(e) => setWaterLiters(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Duration (mins)</label>
                    <input type="number" required value={durationMin} onChange={(e) => setDurationMin(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
              </>
            )}

            {activeBatch.current_stage === "PRESS_MOULDING" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Boards Produced (qty)</label>
                    <input type="number" min="1" required value={boardsCount} onChange={(e) => setBoardsCount(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Machine ID</label>
                    <input required value={machineId} onChange={(e) => setMachineId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Dimensions</label>
                    <input required value={dimensions} onChange={(e) => setDimensions(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Thickness (mm)</label>
                    <input type="number" required value={thicknessMm} onChange={(e) => setThicknessMm(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Energy (kWh)</label>
                    <input type="number" value={energyKwh} onChange={(e) => setEnergyKwh(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Operator</label>
                    <input required value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  </div>
                </div>
              </>
            )}

            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
              Record Stage &amp; Advance Batch
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
