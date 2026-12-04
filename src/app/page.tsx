"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Leaf,
  Truck,
  Recycle,
  Factory,
  ShoppingBag,
  Calendar,
  ArrowRight,
  ShieldCheck,
  Activity,
  BarChart3,
  Cpu,
  MapPin,
} from "lucide-react";
import { formatDateKE, formatKES, formatWeight } from "@/lib/format";

interface PublicSummary {
  metrics: {
    totalCollectedKg: number;
    totalRecyclableKg: number;
    verifiedDeliveries: number;
    boardsProduced: number;
    productsManufactured: number;
    estimatedCo2AvoidedKg: number;
  };
  featuredProducts: Array<{
    id: number;
    product_code: string;
    name: string;
    category: string;
    description: string;
    selling_price_kes: number;
    quantity_available: number;
  }>;
  upcomingEvents: Array<{
    id: number;
    event_code: string;
    name: string;
    event_type: string;
    event_date: string;
    venue: string;
    county: string;
    registered_volunteers: number;
    status: string;
  }>;
  isSampleData: boolean;
}

const PIPELINE_STAGES = [
  "1. Waste Collection",
  "2. Receiving & Weighbridge",
  "3. Material Sorting",
  "4. Shredding",
  "5. Cleaning & Drying",
  "6. Press Moulding",
  "7. Recycled Boards",
  "8. Eco-Furniture Products",
];

export default function LandingPage() {
  const [data, setData] = useState<PublicSummary | null>(null);

  useEffect(() => {
    fetch("/api/public/summary")
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-green-900 flex items-center justify-center text-white shadow-sm">
              <Leaf className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-green-950">TWENDE GREEN</span>
              <span className="hidden sm:inline-block ml-2 text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                Kenya Circular Plastics OS
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-600">
            <a href="#lifecycle" className="hover:text-green-900 transition-colors">
              Recycling Lifecycle
            </a>
            <a href="#products" className="hover:text-green-900 transition-colors">
              Eco-Products
            </a>
            <a href="#events" className="hover:text-green-900 transition-colors">
              Community Drives
            </a>
            <a href="#roles" className="hover:text-green-900 transition-colors">
              Stakeholder Portals
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 text-sm font-semibold text-green-900 hover:bg-green-50 rounded-lg transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/login?mode=register"
              className="px-4 py-2 text-sm font-semibold bg-green-900 hover:bg-green-800 text-white rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-green-950 via-green-900 to-emerald-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-medium text-emerald-200">
              <Activity className="w-3.5 h-3.5 text-sky-400" />
              Real-Time Database Telemetry • Africa/Nairobi • KES
              {data?.isSampleData && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 border border-amber-300/30">
                  Sample Dataset Active
                </span>
              )}
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Digitizing Kenya&apos;s Plastic Waste to{" "}
              <span className="text-emerald-400">Circular Manufacturing</span>
            </h1>
            <p className="text-lg text-emerald-100/90 max-w-2xl leading-relaxed">
              TWENDE GREEN connects collection fleets, weighbridges, sorting &amp; shredding lines,
              hydraulic press-moulding machines, recycled furniture manufacturing, financial ledgers,
              and carbon impact reporting in one intelligent platform.
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <Link
                href="/login"
                className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-green-950 font-bold text-sm shadow-lg transition-all flex items-center gap-2"
              >
                Access Stakeholder Dashboard <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login?mode=register"
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white font-semibold text-sm transition-all"
              >
                Register as Customer or Volunteer
              </Link>
            </div>
          </div>

          {/* Live Impact Snapshot Panel */}
          <div className="lg:col-span-5 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
                  Live Platform Impact
                </p>
                <p className="text-xs text-emerald-100/75">Calculated directly from database records</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs bg-sky-500/20 text-sky-200 px-2.5 py-1 rounded-full border border-sky-400/30">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Live
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-black/20 rounded-xl p-4 border border-white/10">
                <p className="text-xs text-emerald-200/80">Plastic Waste Collected</p>
                <p className="text-2xl font-bold mt-1">
                  {data ? formatWeight(data.metrics.totalCollectedKg) : "Loading..."}
                </p>
              </div>
              <div className="bg-black/20 rounded-xl p-4 border border-white/10">
                <p className="text-xs text-emerald-200/80">Recycled Boards Produced</p>
                <p className="text-2xl font-bold mt-1">
                  {data ? `${data.metrics.boardsProduced.toLocaleString()} boards` : "—"}
                </p>
              </div>
              <div className="bg-black/20 rounded-xl p-4 border border-white/10">
                <p className="text-xs text-emerald-200/80">Eco-Furniture Built</p>
                <p className="text-2xl font-bold mt-1">
                  {data ? `${data.metrics.productsManufactured.toLocaleString()} units` : "—"}
                </p>
              </div>
              <div className="bg-black/20 rounded-xl p-4 border border-white/10">
                <p className="text-xs text-sky-200/90">Est. CO₂e Avoided*</p>
                <p className="text-2xl font-bold mt-1 text-emerald-300">
                  {data ? formatWeight(data.metrics.estimatedCo2AvoidedKg) : "—"}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-emerald-100/70">
              *Estimated using configurable EPA WARM / UNEP lifecycle emission factors. Sample demonstration dataset is clearly labelled inside the system.
            </p>
          </div>
        </div>
      </section>

      {/* 8-Stage Lifecycle Section */}
      <section id="lifecycle" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-900">
            End-to-End Traceable Recycling Pipeline
          </h2>
          <p className="text-gray-600 mt-2 text-sm sm:text-base">
            Every kilogram of HDPE, PET, and HDB plastic is tracked atomically across eight enforced operational stages.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {PIPELINE_STAGES.map((stage, idx) => (
            <div
              key={stage}
              className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm hover:border-emerald-500 transition-colors"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                  Stage {idx + 1}
                </span>
                {idx < 2 ? (
                  <Truck className="w-4 h-4 text-sky-600" />
                ) : idx < 6 ? (
                  <Recycle className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Factory className="w-4 h-4 text-green-900" />
                )}
              </div>
              <p className="font-semibold text-sm text-gray-900">{stage.replace(/^\d+\.\s*/, "")}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Recycled Eco-Products Showcase */}
      <section id="products" className="bg-white border-y border-gray-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Manufactured in Nairobi
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
                Recycled Plastic Lumber &amp; Furniture
              </h2>
            </div>
            <Link
              href="/login"
              className="text-sm font-semibold text-green-900 hover:text-emerald-700 flex items-center gap-1"
            >
              Order as a Customer <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {(data?.featuredProducts ?? []).map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-gray-200 bg-slate-50/70 p-5 flex flex-col justify-between hover:shadow-md transition-shadow"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-900 text-white">
                      {p.category}
                    </span>
                    <span className="text-xs text-gray-500 font-mono">{p.product_code}</span>
                  </div>
                  <h3 className="font-bold text-gray-900 text-lg">{p.name}</h3>
                  <p className="text-sm text-gray-600 mt-2">{p.description}</p>
                </div>
                <div className="mt-5 pt-4 border-t border-gray-200 flex items-center justify-between">
                  <div>
                    <p className="text-xs text-gray-500">Selling Price</p>
                    <p className="font-bold text-green-900 text-base">{formatKES(p.selling_price_kes)}</p>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800">
                    {p.quantity_available} in stock
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Community Clean-Up Events & Stakeholder Portals */}
      <section id="events" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid lg:grid-cols-2 gap-10">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Community Clean-Up Campaigns</h2>
          <p className="text-sm text-gray-600 mb-6">
            Join volunteers across Nairobi, Mombasa, and Kisumu in diverting plastic waste from waterways.
          </p>
          <div className="space-y-4">
            {(data?.upcomingEvents ?? []).map((ev) => (
              <div key={ev.id} className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatDateKE(ev.event_date)} • {ev.event_type}
                  </div>
                  <h3 className="font-bold text-gray-900 mt-1">{ev.name}</h3>
                  <p className="text-xs text-gray-600 mt-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-sky-600" /> {ev.venue} ({ev.county})
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-gray-700">
                  {ev.registered_volunteers} volunteers
                </span>
              </div>
            ))}
          </div>
        </div>

        <div id="roles" className="bg-green-950 text-white rounded-2xl p-8 flex flex-col justify-between">
          <div>
            <h2 className="text-2xl font-bold mb-2">Role-Based Stakeholder Portals</h2>
            <p className="text-sm text-emerald-100/80 mb-6">
              Strict role-based access control isolates operational, financial, and environmental views per stakeholder.
            </p>
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              {[
                { icon: ShieldCheck, title: "Super Administrator", desc: "Full org, finance, RBAC & audit logs" },
                { icon: Truck, title: "Collection Agencies", desc: "Fleet, drivers, weigh-ins & GPS logs" },
                { icon: Factory, title: "Recycling Company", desc: "Verify intake, sorting, moulding & sales" },
                { icon: BarChart3, title: "Environmental Orgs", desc: "Carbon factors, diversion & impact reports" },
                { icon: ShoppingBag, title: "Customers", desc: "Order furniture, track orders & invoices" },
                { icon: Cpu, title: "IoT Weighbridge Ready", desc: "Digital scale & GPS hardware API" },
              ].map((item) => (
                <div key={item.title} className="bg-white/10 rounded-xl p-3.5 border border-white/10">
                  <item.icon className="w-4 h-4 text-emerald-400 mb-1.5" />
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-xs text-emerald-100/75 mt-0.5">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-8">
            <Link
              href="/login"
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-green-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              Launch TWENDE GREEN Workspace <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-200 bg-white py-8 text-center text-xs text-gray-500">
        TWENDE GREEN • Intelligent Real-Time Waste Management &amp; Plastic Recycling Platform • Nairobi, Kenya • Currency: KES • Timezone: Africa/Nairobi
      </footer>
    </div>
  );
}
