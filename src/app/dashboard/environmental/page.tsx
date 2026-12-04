"use client";

import { useEffect, useState, useCallback } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { Globe, Download, Info, Save } from "lucide-react";
import { formatWeight } from "@/lib/format";
import { exportEnvironmentalCertificatePDF } from "@/lib/export";

interface EnvData {
  summary: {
    total_collected_kg: number;
    total_diverted_kg: number;
    total_non_recyclable_kg: number;
    estimated_co2_avoided_kg: number;
    total_recycled_kg: number;
    boards_produced: number;
    products_manufactured: number;
    campaigns_count: number;
    volunteer_participants: number;
    landfillDiversionRatePct: number;
  };
  factors: Array<{
    id: number;
    code: string;
    name: string;
    recyclable: number;
    emission_factor_kg_co2_per_kg: number;
    configurable_note: string;
  }>;
  monthlyImpact: Array<{
    month: string;
    collectedKg: number;
    divertedKg: number;
    estimatedCo2AvoidedKg: number;
  }>;
  methodologyNote: string;
}

export default function EnvironmentalPage() {
  const [data, setData] = useState<EnvData | null>(null);
  const [userRole, setUserRole] = useState("");
  const [editingFactors, setEditingFactors] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [eRes, meRes] = await Promise.all([fetch("/api/environmental"), fetch("/api/auth/me")]);
    if (eRes.ok) {
      const d: EnvData = await eRes.json();
      setData(d);
      const map: Record<string, string> = {};
      d.factors.forEach((f) => (map[f.code] = String(f.emission_factor_kg_co2_per_kg)));
      setEditingFactors(map);
    }
    if (meRes.ok) {
      const me = await meRes.json();
      setUserRole(me.user?.role_code || "");
    }
  }, []);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  async function saveFactor(code: string) {
    const res = await fetch("/api/environmental", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, emissionFactor: Number(editingFactors[code]) }),
    });
    if (res.ok) {
      setSavedMsg(`Updated emission factor for ${code}. Carbon estimates recalculated.`);
      loadData();
    }
  }

  if (!data) return <div className="p-8 text-center text-sm text-gray-500">Calculating environmental impact...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Environmental Impact &amp; Carbon Estimation Engine</h1>
          <p className="text-xs text-gray-500 mt-1">
            Landfill diversion, plastic circularity, and configurable CO₂e substitution estimates
          </p>
        </div>
        <button
          onClick={() =>
            exportEnvironmentalCertificatePDF({
              ...data.summary,
              methodologyNote: data.methodologyNote,
            })
          }
          className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Download className="w-4 h-4" /> Download Sustainability Certificate (PDF)
        </button>
      </div>

      {/* Methodology Disclosure */}
      <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-sky-900">
        <Info className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Carbon Accounting Disclosure (Estimated Values, Not Directly Measured Emissions)</p>
          <p className="mt-0.5 leading-relaxed">
            {data.methodologyNote}. Figures represent modeled greenhouse gas avoidance from substituting virgin resin manufacturing and open disposal, calculated dynamically from verified plastic weights multiplied by each category&apos;s emission factor below.
          </p>
        </div>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {savedMsg}
        </div>
      )}

      {/* Impact Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-green-950 text-white rounded-2xl p-5">
          <p className="text-xs text-emerald-300">Estimated CO₂e Avoided*</p>
          <p className="text-2xl font-bold mt-1">{formatWeight(data.summary.estimated_co2_avoided_kg)}</p>
          <p className="text-[11px] text-emerald-200/80 mt-1">
            {(data.summary.estimated_co2_avoided_kg / 1000).toFixed(2)} tCO₂e estimated
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <p className="text-xs text-gray-500">Verified Plastic Diverted</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{formatWeight(data.summary.total_diverted_kg)}</p>
          <p className="text-xs text-gray-500 mt-1">Diversion Rate: {data.summary.landfillDiversionRatePct}%</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <p className="text-xs text-gray-500">Plastic Moulded into Boards</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{formatWeight(data.summary.total_recycled_kg)}</p>
          <p className="text-xs text-gray-500 mt-1">{data.summary.boards_produced} boards produced</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <p className="text-xs text-gray-500">Community Participation</p>
          <p className="text-2xl font-bold text-sky-700 mt-1">{data.summary.volunteer_participants} participants</p>
          <p className="text-xs text-gray-500 mt-1">{data.summary.campaigns_count} environmental campaigns</p>
        </div>
      </div>

      {/* Monthly Impact Chart */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
        <h2 className="font-bold text-sm text-gray-900 mb-4 flex items-center gap-2">
          <Globe className="w-4 h-4 text-emerald-700" /> Monthly Diversion &amp; Estimated Carbon Avoidance
        </h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.monthlyImpact}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Area type="monotone" dataKey="divertedKg" name="Diverted Plastic (kg)" stroke="#059669" fill="#a7f3d0" />
              <Area type="monotone" dataKey="estimatedCo2AvoidedKg" name="Est. CO2e Avoided (kg)" stroke="#0284c7" fill="#bae6fd" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Configurable Emission Factors Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <h2 className="font-bold text-sm text-gray-900">Configurable Material Carbon Emission Factors</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">Code</th>
                <th className="text-left p-3">Material</th>
                <th className="text-left p-3">Notes &amp; Assumptions</th>
                <th className="text-right p-3">Factor (kg CO₂e / kg)</th>
                {userRole === "SUPER_ADMIN" && <th className="text-right p-3">Update</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.factors.map((f) => (
                <tr key={f.id}>
                  <td className="p-3 font-mono text-xs font-bold text-green-900">{f.code}</td>
                  <td className="p-3 font-medium">{f.name}</td>
                  <td className="p-3 text-xs text-gray-600">{f.configurable_note}</td>
                  <td className="p-3 text-right">
                    {userRole === "SUPER_ADMIN" ? (
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={editingFactors[f.code] ?? ""}
                        onChange={(e) => setEditingFactors({ ...editingFactors, [f.code]: e.target.value })}
                        className="w-24 px-2 py-1 border rounded-lg text-right text-sm"
                      />
                    ) : (
                      <span className="font-bold">{f.emission_factor_kg_co2_per_kg}</span>
                    )}
                  </td>
                  {userRole === "SUPER_ADMIN" && (
                    <td className="p-3 text-right">
                      <button
                        onClick={() => saveFactor(f.code)}
                        className="px-3 py-1 rounded-lg bg-green-900 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Save className="w-3 h-3" /> Save
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
