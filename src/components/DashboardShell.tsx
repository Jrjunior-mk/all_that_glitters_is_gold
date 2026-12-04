"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Trash2,
  Truck,
  Boxes,
  Filter,
  Scissors,
  Droplets,
  Factory,
  ShoppingBag,
  Users,
  Handshake,
  Wallet,
  Globe,
  Calendar,
  UserCheck,
  FileBarChart,
  Bell,
  Settings,
  Leaf,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Radio,
  Inbox,
} from "lucide-react";
import { SIDEBAR_MODULES, ROLE_LABELS, canAccessModule, ModuleId, RoleCode } from "@/lib/rbac";

const ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  "waste-collection": Trash2,
  trucks: Truck,
  inventory: Boxes,
  sorting: Filter,
  shredding: Scissors,
  cleaning: Droplets,
  production: Factory,
  products: ShoppingBag,
  customers: Users,
  requests: Inbox,
  partners: Handshake,
  finance: Wallet,
  environmental: Globe,
  events: Calendar,
  employees: UserCheck,
  reports: FileBarChart,
  notifications: Bell,
  settings: Settings,
};

export interface CurrentUserDTO {
  id: number;
  email: string;
  full_name: string;
  role_code: RoleCode;
  organization_id: number | null;
  agency_id: number | null;
  customer_id: number | null;
  volunteer_id: number | null;
}

export default function DashboardShell({
  user,
  children,
}: {
  user: CurrentUserDTO;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  const visibleNav = SIDEBAR_MODULES.filter((item) => canAccessModule(user.role_code, item.id));

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setUnreadCount(d.unreadCount ?? 0);
      })
      .catch(() => {});

    const es = new EventSource("/api/events");
    es.onopen = () => setSseConnected(true);
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed.type && parsed.type !== "CONNECTED") {
          setLiveToast(parsed.message || "Real-time update received");
          setUnreadCount((c) => c + 1);
          window.dispatchEvent(new CustomEvent("twende:realtime", { detail: parsed }));
          setTimeout(() => setLiveToast(null), 5000);
        }
      } catch {
        // ignore heartbeat
      }
    };
    es.onerror = () => setSseConnected(false);
    return () => es.close();
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-gray-900">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-green-950 text-white flex flex-col transition-all duration-200 ${
          collapsed ? "w-20" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Brand */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Leaf className="w-5 h-5 text-emerald-400" />
            </div>
            {!collapsed && (
              <div className="leading-tight">
                <p className="font-bold text-sm tracking-wide">TWENDE GREEN</p>
                <p className="text-[10px] text-emerald-300/80">Circular Recycling OS</p>
              </div>
            )}
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex p-1.5 rounded-lg hover:bg-white/10 text-emerald-200"
            title="Toggle Sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = ICONS[item.id];
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                {!collapsed && item.id === "notifications" && unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-400 text-green-950">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-white/10 shrink-0">
          {!collapsed && (
            <div className="mb-2 px-2">
              <p className="text-xs font-semibold truncate">{user.full_name}</p>
              <p className="text-[11px] text-emerald-300 truncate">{ROLE_LABELS[user.role_code]}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-red-500/20 text-xs font-semibold text-emerald-100 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {!collapsed && "Sign Out"}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-gray-200 hover:bg-slate-50"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                {ROLE_LABELS[user.role_code]}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                Sample Kenyan Dataset Included
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:flex items-center gap-1.5 text-xs text-gray-500">
              <Radio className={`w-3.5 h-3.5 ${sseConnected ? "text-emerald-600" : "text-gray-400"}`} />
              {sseConnected ? "Real-time Sync Active" : "Syncing..."} • EAT (KES)
            </span>
            <Link
              href="/dashboard/notifications"
              className="relative p-2 rounded-lg border border-gray-200 hover:bg-slate-50 text-gray-700"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        {/* Live SSE Toast */}
        {liveToast && (
          <div className="fixed bottom-5 right-5 z-50 bg-green-900 text-white px-4 py-3 rounded-xl shadow-xl border border-emerald-400/40 flex items-center gap-3 text-sm max-w-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
            <span>{liveToast}</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
