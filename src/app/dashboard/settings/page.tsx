"use client";

import { useEffect, useState, useCallback } from "react";
import { Shield, Cpu, Download, Plus, X, Activity } from "lucide-react";
import { formatDateTimeKE } from "@/lib/format";

interface SettingsPayload {
  users: Array<{
    id: number;
    email: string;
    full_name: string;
    role_code: string;
    organization_name: string | null;
    status: string;
    last_login_at: string | null;
  }>;
  roles: Array<{ code: string; name: string }>;
  agencies: Array<{ id: number; name: string }>;
  settings: Array<{ key: string; value: string; description: string }>;
  auditLogs: Array<{
    id: number;
    user_email: string;
    user_role: string;
    action: string;
    entity_type: string;
    entity_id: string;
    details: string;
    created_at: string;
  }>;
  iotLogs: Array<{
    id: number;
    device_id: string;
    device_type: string;
    payload_json: string;
    processed_status: string;
    created_at: string;
  }>;
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showNewUser, setShowNewUser] = useState(false);

  // New user form
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleCode, setRoleCode] = useState("RECYCLING_COMPANY");
  const [agencyId, setAgencyId] = useState("");
  const [password, setPassword] = useState("Twende@2026");

  // IoT Weighbridge test simulator
  const [iotGross, setIotGross] = useState("2850");
  const [iotTare, setIotTare] = useState("350");
  const [iotCat, setIotCat] = useState("HDPE");

  const loadData = useCallback(async () => {
    const res = await fetch("/api/settings");
    if (res.status === 403 || res.status === 401) {
      setError("Access restricted to Super Administrators.");
      return;
    }
    if (res.ok) {
      setData(await res.json());
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_USER",
        email,
        fullName,
        roleCode,
        agencyId: agencyId ? Number(agencyId) : null,
        password,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setFeedback(`Created account ${email} (${roleCode}).`);
      setShowNewUser(false);
      setEmail("");
      setFullName("");
      loadData();
    } else {
      setFeedback(d.error);
    }
  }

  async function toggleUserStatus(userId: number, currentStatus: string) {
    const nextStatus = currentStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_USER", userId, status: nextStatus }),
    });
    loadData();
  }

  async function triggerIotWeighbridge(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/iot/weighbridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: "WB-NRB-01",
        deviceType: "WEIGHBRIDGE",
        truckId: 1,
        grossWeightKg: Number(iotGross),
        tareWeightKg: Number(iotTare),
        plasticCategoryCode: iotCat,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setFeedback(`IoT Weighbridge WB-NRB-01 pushed ${d.reading.net_weight_kg} kg (${d.reading.transaction_ref}) to Waste Collection queue!`);
      loadData();
    }
  }

  if (error) return <div className="p-8 bg-red-50 border border-red-200 rounded-2xl text-red-800 text-sm">{error}</div>;
  if (!data) return <div className="p-8 text-center text-sm text-gray-500">Loading administration &amp; audit settings...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">System Administration, RBAC &amp; IoT Integration</h1>
          <p className="text-xs text-gray-500 mt-1">
            Manage users &amp; roles, inspect security audit trails, configure Kenyan defaults, test IoT weighbridges, and export backups
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href="/api/settings?backup=json"
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-emerald-700" /> Backup JSON
          </a>
          <button
            onClick={() => setShowNewUser(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Create User
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* User & Role Management */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center gap-2">
          <Shield className="w-4 h-4 text-green-900" />
          <h2 className="font-bold text-sm text-gray-900">User Accounts &amp; Role Assignments ({data.users.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3">User</th>
                <th className="text-left p-3">Role</th>
                <th className="text-left p-3">Organization</th>
                <th className="text-left p-3">Last Login</th>
                <th className="text-left p-3">Status</th>
                <th className="text-right p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3">
                    <p className="font-semibold text-gray-900">{u.full_name}</p>
                    <p className="text-xs text-gray-500 font-mono">{u.email}</p>
                  </td>
                  <td className="p-3 text-xs font-semibold text-green-900">{u.role_code}</td>
                  <td className="p-3 text-xs text-gray-600">{u.organization_name || "Individual"}</td>
                  <td className="p-3 text-xs text-gray-500">{formatDateTimeKE(u.last_login_at)}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${u.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => toggleUserStatus(u.id, u.status)}
                      className="px-2.5 py-1 rounded-lg border border-gray-300 text-xs font-semibold hover:bg-slate-50"
                    >
                      {u.status === "ACTIVE" ? "Suspend" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* IoT Weighbridge Readiness & System Configuration */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-sm text-gray-900">
            <Cpu className="w-4 h-4 text-sky-600" /> IoT Weighbridge &amp; GPS Telemetry Readiness
          </div>
          <p className="text-xs text-gray-600">
            Digital weighing scales and truck GPS units integrate via <code className="bg-slate-100 px-1.5 py-0.5 rounded">POST /api/iot/weighbridge</code>. Simulate an automated scale capture below:
          </p>
          <form onSubmit={triggerIotWeighbridge} className="grid grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold mb-1">Gross (kg)</label>
              <input type="number" value={iotGross} onChange={(e) => setIotGross(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tare (kg)</label>
              <input type="number" value={iotTare} onChange={(e) => setIotTare(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Category</label>
              <select value={iotCat} onChange={(e) => setIotCat(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg text-sm bg-white">
                <option value="HDPE">HDPE</option>
                <option value="PET">PET</option>
                <option value="HDB">HDB</option>
              </select>
            </div>
            <button type="submit" className="col-span-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold">
              Push Simulated IoT Scale Reading (WB-NRB-01)
            </button>
          </form>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-sm text-gray-900">System Defaults &amp; Regional Settings</h2>
          <div className="divide-y divide-gray-100 text-xs">
            {data.settings.map((s) => (
              <div key={s.key} className="py-2 flex justify-between gap-4">
                <div>
                  <p className="font-mono font-bold text-green-900">{s.key}</p>
                  <p className="text-gray-500">{s.description}</p>
                </div>
                <span className="font-semibold text-gray-800 text-right">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center gap-2">
          <Activity className="w-4 h-4 text-green-900" />
          <h2 className="font-bold text-sm text-gray-900">Security &amp; Operational Audit Trail</h2>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 uppercase text-gray-500 border-b sticky top-0">
              <tr>
                <th className="text-left p-3">Timestamp (EAT)</th>
                <th className="text-left p-3">Actor</th>
                <th className="text-left p-3">Action</th>
                <th className="text-left p-3">Entity</th>
                <th className="text-left p-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 text-gray-500 whitespace-nowrap">{formatDateTimeKE(log.created_at)}</td>
                  <td className="p-3">
                    <span className="font-mono">{log.user_email}</span>
                    <span className="block text-[10px] text-gray-400">{log.user_role}</span>
                  </td>
                  <td className="p-3 font-bold text-green-900">{log.action}</td>
                  <td className="p-3">{log.entity_type} #{log.entity_id}</td>
                  <td className="p-3 text-gray-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNewUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={createUser} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Create Platform User</h3>
              <button type="button" onClick={() => setShowNewUser(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Role</label>
              <select value={roleCode} onChange={(e) => setRoleCode(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {data.roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
              </select>
            </div>
            {roleCode === "COLLECTION_AGENCY" && (
              <div>
                <label className="block text-xs font-semibold mb-1">Assign Collection Agency</label>
                <select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                  {data.agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Initial Password</label>
              <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Create Account
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
