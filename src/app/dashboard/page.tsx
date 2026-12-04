"use client";

import { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  Trash2,
  Recycle,
  AlertTriangle,
  Boxes,
  Cog,
  Layers,
  Package,
  Users,
  Truck,
  UserCheck,
  HeartHandshake,
  TrendingUp,
  TrendingDown,
  Wallet,
  Receipt,
  Globe,
  Filter,
  RefreshCw,
} from "lucide-react";
import { formatKES, formatWeight } from "@/lib/format";

interface KpiMetric {
  value: number | null;
  previous: number | null;
  deltaPct: number;
  trend: number[];
}

interface DashboardResponse {
  role: string;
  period: string;
  canSeeFinance: boolean;
  kpis: Record<string, KpiMetric>;
  charts: {
    collectionTrends: Array<{ month: string; totalKg: number; recyclableKg: number; co2AvoidedKg: number }>;
    byCategory: Array<{ category: string; weightKg: number }>;
    byAgency: Array<{ agency: string; weightKg: number; trips: number }>;
    byLocation: Array<{ location: string; weightKg: number }>;
    productsChart: Array<{ name: string; category: string; manufactured: number; available: number }>;
    monthlySalesRevenue: Array<{ month: string; salesKes: number; orders: number }>;
    expenditureBreakdown: Array<{ category: string; amountKes: number }>;
    environmentalTrends: Array<{ month: string; co2AvoidedKg: number; recyclableKg: number }>;
    truckPerformance: Array<{ truck: string; agency: string; totalKg: number; deliveries: number }>;
    recyclingEfficiency: Array<{ batch: string; category: string; inputKg: number; outputKg: number; yieldPct: number }>;
  };
  filters: {
    agencies: Array<{ id: number; name: string }>;
    locations: Array<{ id: number; name: string }>;
    categories: Array<{ code: string; name: string }>;
  };
  roleSpecific: Record<string, unknown>;
}

const CHART_COLORS = ["#14532d", "#059669", "#0284c7", "#10b981", "#f59e0b", "#64748b"];

function MiniSparkline({ data, color = "#059669" }: { data: number[]; color?: string }) {
  const pts = data.length > 1 ? data : [0, data[0] ?? 0];
  const chartData = pts.map((v, idx) => ({ idx, v }));
  return (
    <div className="h-10 w-24">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData}>
          <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function KpiCard({
  title,
  valueText,
  metric,
  icon: Icon,
  accent = "emerald",
}: {
  title: string;
  valueText: string;
  metric: KpiMetric;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "emerald" | "blue" | "amber" | "forest";
}) {
  const positive = metric.deltaPct >= 0;
  const iconBg =
    accent === "blue"
      ? "bg-sky-50 text-sky-700"
      : accent === "amber"
      ? "bg-amber-50 text-amber-700"
      : accent === "forest"
      ? "bg-green-900 text-white"
      : "bg-emerald-50 text-emerald-700";

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-gray-500">{title}</p>
          <p className="text-xl font-bold text-gray-900 mt-1">{valueText}</p>
        </div>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-xs">
          {positive ? (
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <TrendingDown className="w-3.5 h-3.5 text-red-600" />
          )}
          <span className={`font-semibold ${positive ? "text-emerald-700" : "text-red-600"}`}>
            {positive ? "+" : ""}
            {metric.deltaPct}%
          </span>
          <span className="text-gray-400">vs prev</span>
        </div>
        <MiniSparkline
          data={metric.trend}
          color={accent === "blue" ? "#0284c7" : "#059669"}
        />
      </div>
    </div>
  );
}

export default function DashboardOverviewPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("year");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [category, setCategory] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ period });
    if (period === "custom" && startDate) params.set("startDate", startDate);
    if (period === "custom" && endDate) params.set("endDate", endDate);
    if (agencyId) params.set("agencyId", agencyId);
    if (locationId) params.set("locationId", locationId);
    if (category) params.set("category", category);

    try {
      const res = await fetch(`/api/dashboard?${params.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate, agencyId, locationId, category]);

  useEffect(() => {
    loadDashboard();
    const handler = () => loadDashboard();
    window.addEventListener("twende:realtime", handler);
    return () => window.removeEventListener("twende:realtime", handler);
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500">
        Calculating live database analytics...
      </div>
    );
  }

  if (!data) {
    return <div className="p-8 text-center text-red-600">Failed to load dashboard data.</div>;
  }

  const k = data.kpis;
  const isCustomer = data.role === "CUSTOMER";
  const isVolunteer = data.role === "VOLUNTEER";

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {data.role === "SUPER_ADMIN"
                ? "Executive Operations Overview"
                : data.role === "COLLECTION_AGENCY"
                ? "Collection Agency Performance Dashboard"
                : data.role === "RECYCLING_COMPANY"
                ? "Recycling & Manufacturing Plant Overview"
                : data.role === "ENVIRONMENTAL_ORG"
                ? "Environmental Impact & Sustainability Monitor"
                : data.role === "CUSTOMER"
                ? "Customer Portal & Orders Overview"
                : "Community Volunteer Impact Portal"}
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              All metrics calculated in real time from TWENDE GREEN relational database • Africa/Nairobi • KES
            </p>
          </div>
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold transition-colors self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Live Data
          </button>
        </div>

        {/* Multi-dimensional Filters */}
        {!isCustomer && !isVolunteer && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-gray-100">
            <span className="text-xs font-semibold text-gray-600 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> Filters:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "today", label: "Today" },
                { id: "week", label: "This Week" },
                { id: "month", label: "This Month" },
                { id: "year", label: "This Year" },
                { id: "custom", label: "Custom" },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    period === p.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-gray-700 hover:bg-slate-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {period === "custom" && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1 border border-gray-300 rounded-lg text-xs"
                />
                <span className="text-xs text-gray-400">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1 border border-gray-300 rounded-lg text-xs"
                />
              </div>
            )}

            <select
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
            >
              <option value="">All Collection Agencies</option>
              {data.filters.agencies.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
            >
              <option value="">All Locations</option>
              {data.filters.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
            >
              <option value="">All Plastic Categories</option>
              {data.filters.categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Role-specific quick panels for Customer & Volunteer */}
      {isCustomer && (
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h2 className="font-bold text-gray-900 mb-3">My Recent Orders &amp; Invoices</h2>
          {((data.roleSpecific?.myOrders as Array<Record<string, unknown>>) ?? []).length === 0 ? (
            <p className="text-sm text-gray-500">No orders placed yet. Visit Product Management to order recycled furniture.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-gray-500 bg-slate-50">
                  <tr>
                    <th className="text-left p-2.5">Order Ref</th>
                    <th className="text-left p-2.5">Product</th>
                    <th className="text-right p-2.5">Qty</th>
                    <th className="text-right p-2.5">Total</th>
                    <th className="text-left p-2.5">Invoice</th>
                    <th className="text-right p-2.5">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {((data.roleSpecific?.myOrders as Array<Record<string, unknown>>) ?? []).map((o) => (
                    <tr key={String(o.id)}>
                      <td className="p-2.5 font-mono text-xs">{String(o.sale_ref)}</td>
                      <td className="p-2.5 font-medium">{String(o.product_name)}</td>
                      <td className="p-2.5 text-right">{String(o.quantity)}</td>
                      <td className="p-2.5 text-right font-semibold">{formatKES(Number(o.total_amount_kes))}</td>
                      <td className="p-2.5 text-xs">{String(o.invoice_number)} ({String(o.invoice_status)})</td>
                      <td className="p-2.5 text-right text-amber-700 font-semibold">{formatKES(Number(o.balance_kes ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 15 KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard
          title="Total Plastic Waste Collected"
          valueText={formatWeight(k.totalPlasticCollectedKg.value)}
          metric={k.totalPlasticCollectedKg}
          icon={Trash2}
          accent="forest"
        />
        <KpiCard
          title="Recyclable Plastic Received"
          valueText={formatWeight(k.totalRecyclableReceivedKg.value)}
          metric={k.totalRecyclableReceivedKg}
          icon={Recycle}
          accent="emerald"
        />
        <KpiCard
          title="Non-Recyclable Waste"
          valueText={formatWeight(k.totalNonRecyclableKg.value)}
          metric={k.totalNonRecyclableKg}
          icon={AlertTriangle}
          accent="amber"
        />
        <KpiCard
          title="Plastic Currently in Inventory"
          valueText={formatWeight(k.totalInventoryKg.value)}
          metric={k.totalInventoryKg}
          icon={Boxes}
          accent="blue"
        />
        <KpiCard
          title="Total Plastic Processed"
          valueText={formatWeight(k.totalPlasticProcessedKg.value)}
          metric={k.totalPlasticProcessedKg}
          icon={Cog}
          accent="emerald"
        />

        <KpiCard
          title="Recycled Boards Manufactured"
          valueText={`${(k.totalRecycledBoards.value ?? 0).toLocaleString()} boards`}
          metric={k.totalRecycledBoards}
          icon={Layers}
          accent="forest"
        />
        <KpiCard
          title="Finished Products Built"
          valueText={`${(k.totalFinishedProducts.value ?? 0).toLocaleString()} units`}
          metric={k.totalFinishedProducts}
          icon={Package}
          accent="emerald"
        />
        <KpiCard
          title="Registered Customers"
          valueText={`${(k.registeredCustomers.value ?? 0).toLocaleString()}`}
          metric={k.registeredCustomers}
          icon={Users}
          accent="blue"
        />
        <KpiCard
          title="Active Collection Trucks"
          valueText={`${(k.activeTrucks.value ?? 0).toLocaleString()} trucks`}
          metric={k.activeTrucks}
          icon={Truck}
          accent="blue"
        />
        <KpiCard
          title="Employees"
          valueText={`${(k.employeesCount.value ?? 0).toLocaleString()}`}
          metric={k.employeesCount}
          icon={UserCheck}
          accent="forest"
        />

        <KpiCard
          title="Community Volunteers"
          valueText={`${(k.volunteersCount.value ?? 0).toLocaleString()}`}
          metric={k.volunteersCount}
          icon={HeartHandshake}
          accent="emerald"
        />
        {data.canSeeFinance && (
          <>
            <KpiCard
              title="Total Revenue (KES)"
              valueText={formatKES(k.totalRevenueKes.value)}
              metric={k.totalRevenueKes}
              icon={Wallet}
              accent="emerald"
            />
            <KpiCard
              title="Total Expenditure (KES)"
              valueText={formatKES(k.totalExpenditureKes.value)}
              metric={k.totalExpenditureKes}
              icon={Receipt}
              accent="amber"
            />
            <KpiCard
              title="Net Profit (KES)"
              valueText={formatKES(k.netProfitKes.value)}
              metric={k.netProfitKes}
              icon={TrendingUp}
              accent="forest"
            />
          </>
        )}
        <KpiCard
          title="Est. Carbon Avoided (CO₂e)*"
          valueText={formatWeight(k.estimatedCarbonAvoidedKg.value)}
          metric={k.estimatedCarbonAvoidedKg}
          icon={Globe}
          accent="blue"
        />
      </div>

      {/* 10 Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Waste Collection Trends Over Time */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">1. Waste Collection Trends Over Time (kg)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.collectionTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="totalKg" name="Total Collected (kg)" stroke="#14532d" fill="#bbf7d0" />
                <Area type="monotone" dataKey="recyclableKg" name="Recyclable (kg)" stroke="#059669" fill="#6ee7b7" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Plastic Categories Collected */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">2. Plastic Categories Collected (kg)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.charts.byCategory}
                  dataKey="weightKg"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={88}
                  label
                >
                  {data.charts.byCategory.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Waste Collected by Agency */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">3. Waste Collected by Agency (kg)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byAgency}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="agency" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="weightKg" name="Weight (kg)" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Waste Collected by Location */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">4. Waste Collected by Location (kg)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byLocation} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="location" type="category" width={130} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="weightKg" name="Weight (kg)" fill="#0284c7" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Recycled Products Manufactured */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">5. Recycled Products Manufactured &amp; Available</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.productsChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="manufactured" name="Manufactured" fill="#14532d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="available" name="Available Stock" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6 & 7 Financial Charts (only for authorized finance roles) */}
        {data.canSeeFinance && (
          <>
            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
              <h3 className="font-bold text-gray-900 text-sm mb-4">6. Monthly Sales Revenue (KES)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.monthlySalesRevenue}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="salesKes" name="Sales (KES)" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
              <h3 className="font-bold text-gray-900 text-sm mb-4">7. Expenditure Breakdown (KES)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.expenditureBreakdown}
                      dataKey="amountKes"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      outerRadius={85}
                      label
                    >
                      {data.charts.expenditureBreakdown.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {/* 8. Environmental Impact Trends */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">
            8. Environmental Impact Trends (Est. kg CO₂e Avoided)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.charts.environmentalTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="co2AvoidedKg" name="Est. CO2e Avoided (kg)" stroke="#0284c7" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 9. Collection Truck Performance */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">9. Collection Truck Performance (kg)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.truckPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="truck" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="totalKg" name="Weight Transported (kg)" fill="#14532d" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 10. Recycling Efficiency */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h3 className="font-bold text-gray-900 text-sm mb-4">10. Recycling Batch Efficiency Yield (%)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.recyclingEfficiency}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="batch" tick={{ fontSize: 9 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="yieldPct" name="Material Yield (%)" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
