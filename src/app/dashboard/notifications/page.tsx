"use client";

import { useEffect, useState, useCallback } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { formatDateTimeKE } from "@/lib/format";

interface NotifRow {
  id: number;
  title: string;
  message: string;
  severity: string;
  target_role: string;
  related_module: string | null;
  related_ref: string | null;
  is_read: number;
  created_at: string;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotifRow[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const d = await res.json();
      setItems(d.notifications);
    }
  }, []);

  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [load]);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Real-Time System Notifications</h1>
          <p className="text-xs text-gray-500 mt-1">
            Alerts for waste deliveries, low stock, production completion, invoices, and community events
          </p>
        </div>
        <button
          onClick={markAllRead}
          className="px-4 py-2 rounded-xl bg-white border border-gray-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
        >
          <CheckCheck className="w-4 h-4 text-emerald-700" /> Mark All Read
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm divide-y divide-gray-100">
        {items.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">No notifications available.</div>
        ) : (
          items.map((n) => (
            <div key={n.id} className={`p-4 flex items-start justify-between gap-4 ${n.is_read === 0 ? "bg-emerald-50/40" : ""}`}>
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    n.severity === "ALERT"
                      ? "bg-red-100 text-red-700"
                      : n.severity === "WARNING"
                      ? "bg-amber-100 text-amber-700"
                      : n.severity === "SUCCESS"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-sky-100 text-sky-700"
                  }`}
                >
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm text-gray-900">{n.title}</p>
                    {n.is_read === 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">NEW</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 mt-0.5">{n.message}</p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {formatDateTimeKE(n.created_at)} {n.related_ref ? `• Ref: ${n.related_ref}` : ""}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-gray-600 shrink-0">
                {n.target_role === "USER" ? "For you" : n.target_role}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
