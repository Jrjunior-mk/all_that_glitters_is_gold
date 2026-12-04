"use client";

import { useEffect, useState, useCallback } from "react";
import { Package, Factory, Plus, ShoppingCart, X, CheckCircle2 } from "lucide-react";
import { formatDateKE, formatKES } from "@/lib/format";

interface ProductRow {
  id: number;
  product_code: string;
  name: string;
  category: string;
  description: string;
  boards_per_unit: number;
  materials_consumed_desc: string;
  production_cost_kes: number;
  selling_price_kes: number;
  quantity_manufactured: number;
  quantity_available: number;
  manufacturing_date: string | null;
  quality_inspection_status: string;
}

interface BoardBatch {
  id: number;
  production_batch_number: string;
  plastic_category_code: string;
  quantity_available: number;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [boards, setBoards] = useState<BoardBatch[]>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [userRole, setUserRole] = useState<string>("");
  const [modal, setModal] = useState<"create" | "manufacture" | "order" | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductRow | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Manufacture form
  const [boardBatchId, setBoardBatchId] = useState("");
  const [qtyTargeted, setQtyTargeted] = useState("5");
  const [qtyRejected, setQtyRejected] = useState("0");
  const [lossKg, setLossKg] = useState("2");

  // Create product form
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Tables");
  const [description, setDescription] = useState("");
  const [boardsPerUnit, setBoardsPerUnit] = useState("2");
  const [costKes, setCostKes] = useState("6500");
  const [priceKes, setPriceKes] = useState("13500");

  // Customer order form
  const [orderQty, setOrderQty] = useState("1");
  const [orderNotes, setOrderNotes] = useState("");

  const loadData = useCallback(async () => {
    const [pRes, meRes] = await Promise.all([fetch("/api/products"), fetch("/api/auth/me")]);
    if (pRes.ok) {
      const data = await pRes.json();
      setProducts(data.products);
      setBoards(data.boards);
      setOrders(data.productionOrders);
      if (!boardBatchId && data.boards?.[0]) setBoardBatchId(String(data.boards[0].id));
    }
    if (meRes.ok) {
      const me = await meRes.json();
      setUserRole(me.user?.role_code || "");
    }
  }, [boardBatchId]);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  const canManage = userRole === "SUPER_ADMIN" || userRole === "RECYCLING_COMPANY";

  async function handleManufacture(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    setFeedback(null);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MANUFACTURE",
        productId: selectedProduct.id,
        boardBatchId: Number(boardBatchId),
        quantityTargeted: Number(qtyTargeted),
        quantityRejected: Number(qtyRejected),
        productionLossKg: Number(lossKg),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Order ${data.order.order_ref} complete! Consumed ${data.order.boards_consumed} boards; added ${data.order.quantity_passed} finished units.`,
    });
    setModal(null);
    loadData();
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_PRODUCT",
        name,
        category,
        description,
        boardsPerUnit: Number(boardsPerUnit),
        productionCostKes: Number(costKes),
        sellingPriceKes: Number(priceKes),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error });
      return;
    }
    setFeedback({ type: "ok", msg: `Added ${name} (${data.product.product_code}) to catalog.` });
    setModal(null);
    setName("");
    setDescription("");
    loadData();
  }

  async function handleOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    setFeedback(null);
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_SALE",
        productId: selectedProduct.id,
        quantity: Number(orderQty),
        notes: orderNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Order ${data.sale.sale_ref} submitted! Invoice ${data.sale.invoice_number} generated for ${formatKES(data.sale.total_amount_kes)}. View in Finance.`,
    });
    setModal(null);
    loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {userRole === "CUSTOMER" ? "Recycled Eco-Furniture Catalog" : "Stage 6: Finished Product Manufacturing & Catalog"}
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            {userRole === "CUSTOMER"
              ? "Browse furniture built from Kenyan recycled plastic boards and submit instant orders"
              : "Convert recycled plastic boards into tables, chairs, and custom furniture with automatic board deduction"}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setModal("create")}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> New Product Definition
          </button>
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

      {/* Product Cards Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {products.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="px-2.5 py-0.5 rounded-full bg-green-900 text-white text-xs font-semibold">
                  {p.category}
                </span>
                <span className="font-mono text-xs text-gray-500">{p.product_code}</span>
              </div>
              <h3 className="font-bold text-gray-900 text-lg">{p.name}</h3>
              <p className="text-xs text-gray-600 mt-1.5 leading-relaxed">{p.description}</p>

              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-gray-100 text-xs space-y-1">
                <p><span className="text-gray-500">Materials:</span> {p.materials_consumed_desc}</p>
                <p><span className="text-gray-500">Boards / Unit:</span> {p.boards_per_unit} recycled boards</p>
                <p>
                  <span className="text-gray-500">QC Status:</span>{" "}
                  <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {p.quality_inspection_status}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-gray-500">Selling Price</p>
                  <p className="text-lg font-bold text-green-900">{formatKES(p.selling_price_kes)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-gray-500">Available Stock</p>
                  <p className="text-sm font-bold text-emerald-700">{p.quantity_available} units</p>
                </div>
              </div>

              {canManage ? (
                <button
                  onClick={() => { setSelectedProduct(p); setModal("manufacture"); }}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Factory className="w-4 h-4" /> Manufacture Units (Use Boards)
                </button>
              ) : (
                <button
                  disabled={p.quantity_available <= 0}
                  onClick={() => { setSelectedProduct(p); setOrderQty("1"); setModal("order"); }}
                  className="w-full py-2 rounded-xl bg-green-900 hover:bg-green-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <ShoppingCart className="w-4 h-4" /> Submit Customer Order
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Production Orders History (for Plant/Admin) */}
      {canManage && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex items-center gap-2">
            <Package className="w-4 h-4 text-green-900" />
            <h2 className="font-bold text-sm text-gray-900">Recent Furniture Manufacturing Orders</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
                <tr>
                  <th className="text-left p-3">Order Ref</th>
                  <th className="text-left p-3">Product</th>
                  <th className="text-left p-3">Board Batch</th>
                  <th className="text-right p-3">Boards Used</th>
                  <th className="text-right p-3">Passed / Rejected</th>
                  <th className="text-right p-3">Prod. Cost</th>
                  <th className="text-left p-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((o) => (
                  <tr key={String(o.id)}>
                    <td className="p-3 font-mono text-xs font-bold text-green-900">{String(o.order_ref)}</td>
                    <td className="p-3 font-medium">{String(o.product_name)}</td>
                    <td className="p-3 font-mono text-xs">{String(o.production_batch_number || "—")}</td>
                    <td className="p-3 text-right">{String(o.boards_consumed)}</td>
                    <td className="p-3 text-right">
                      <span className="text-emerald-700 font-semibold">{String(o.quantity_passed)}</span> /{" "}
                      <span className="text-red-600">{String(o.quantity_rejected)}</span>
                    </td>
                    <td className="p-3 text-right">{formatKES(Number(o.production_cost_total_kes))}</td>
                    <td className="p-3 text-xs text-gray-600">{formatDateKE(String(o.manufacturing_date))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manufacture Modal */}
      {modal === "manufacture" && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleManufacture} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Manufacture: {selectedProduct.name}</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Source Recycled Boards Batch</label>
              <select value={boardBatchId} onChange={(e) => setBoardBatchId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.production_batch_number} ({b.plastic_category_code} • {b.quantity_available} boards avail)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Target Units</label>
                <input type="number" min="1" required value={qtyTargeted} onChange={(e) => setQtyTargeted(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Rejected</label>
                <input type="number" min="0" required value={qtyRejected} onChange={(e) => setQtyRejected(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Loss (kg)</label>
                <input type="number" step="0.1" min="0" value={lossKg} onChange={(e) => setLossKg(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <p className="text-xs text-gray-600 bg-slate-50 p-2.5 rounded-lg">
              Requires <strong>{Number(qtyTargeted || 0) * selectedProduct.boards_per_unit}</strong> recycled boards from selected batch.
            </p>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Confirm Manufacturing &amp; Deduct Boards
            </button>
          </form>
        </div>
      )}

      {/* Create Product Modal */}
      {modal === "create" && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateProduct} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Add Finished Product</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Product Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Recycled Garden Pergola" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="Tables">Tables</option>
                  <option value="Chairs">Chairs</option>
                  <option value="Furniture">Furniture</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Boards per Unit</label>
                <input type="number" min="1" required value={boardsPerUnit} onChange={(e) => setBoardsPerUnit(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Prod. Cost (KES)</label>
                <input type="number" required value={costKes} onChange={(e) => setCostKes(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Selling Price (KES)</label>
                <input type="number" required value={priceKes} onChange={(e) => setPriceKes(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Save Product to Catalog
            </button>
          </form>
        </div>
      )}

      {/* Customer Order Modal */}
      {modal === "order" && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleOrder} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Order: {selectedProduct.name}</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quantity (Max {selectedProduct.quantity_available})</label>
              <input type="number" min="1" max={selectedProduct.quantity_available} required value={orderQty} onChange={(e) => setOrderQty(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Delivery Instructions</label>
              <input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Delivery address / contact note" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 text-sm font-bold text-green-900 flex justify-between">
              <span>Order Total:</span>
              <span>{formatKES(Number(orderQty || 0) * selectedProduct.selling_price_kes)}</span>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Confirm Order &amp; Generate Invoice
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
