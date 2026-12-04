"use client";

import { useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { Truck, UserPlus, Plus, MapPin, X } from "lucide-react";
import { formatDateTimeKE, formatKg } from "@/lib/format";
import type { MapMarker } from "@/components/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/LeafletMap"), {
  ssr: false,
  loading: () => <div className="h-80 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-gray-500">Loading OpenStreetMap Kenya telemetry...</div>,
});

interface TruckRow {
  id: number;
  agency_id: number;
  agency_name: string;
  registration_number: string;
  driver_name: string | null;
  driver_ref: string | null;
  driver_phone: string | null;
  capacity_kg: number;
  operational_status: string;
  last_collection_at: string | null;
  latitude: number;
  longitude: number;
  gps_device_id: string | null;
  total_weight_kg: number;
  total_trips: number;
}

export default function TrucksPage() {
  const [trucks, setTrucks] = useState<TruckRow[]>([]);
  const [drivers, setDrivers] = useState<Array<{ id: number; full_name: string; national_id_or_ref: string; license_number: string; agency_name: string }>>([]);
  const [agencies, setAgencies] = useState<Array<{ id: number; name: string }>>([]);
  const [locations, setLocations] = useState<Array<{ id: number; name: string; county: string; latitude: number; longitude: number }>>([]);
  const [modal, setModal] = useState<"truck" | "driver" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Forms
  const [agencyId, setAgencyId] = useState("");
  const [regNo, setRegNo] = useState("");
  const [driverId, setDriverId] = useState("");
  const [capacityKg, setCapacityKg] = useState("4500");
  const [gpsId, setGpsId] = useState("");
  const [dName, setDName] = useState("");
  const [dRef, setDRef] = useState("");
  const [dLic, setDLic] = useState("");
  const [dPhone, setDPhone] = useState("+254 7");

  const loadData = useCallback(async () => {
    const res = await fetch("/api/trucks");
    if (res.ok) {
      const data = await res.json();
      setTrucks(data.trucks);
      setDrivers(data.drivers);
      setAgencies(data.agencies);
      setLocations(data.locations);
      if (!agencyId && data.agencies?.[0]) setAgencyId(String(data.agencies[0].id));
      if (!driverId && data.drivers?.[0]) setDriverId(String(data.drivers[0].id));
    }
  }, [agencyId, driverId]);

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener("twende:realtime", h);
    return () => window.removeEventListener("twende:realtime", h);
  }, [loadData]);

  async function saveTruck(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "TRUCK",
        agencyId: Number(agencyId),
        registrationNumber: regNo,
        driverId: driverId ? Number(driverId) : null,
        capacityKg: Number(capacityKg),
        gpsDeviceId: gpsId,
      }),
    });
    if (res.ok) {
      setFeedback(`Truck ${regNo.toUpperCase()} registered successfully.`);
      setModal(null);
      setRegNo("");
      loadData();
    }
  }

  async function saveDriver(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "DRIVER",
        agencyId: Number(agencyId),
        fullName: dName,
        nationalIdOrRef: dRef,
        licenseNumber: dLic,
        phone: dPhone,
      }),
    });
    if (res.ok) {
      setFeedback(`Driver ${dName} registered successfully.`);
      setModal(null);
      setDName("");
      setDRef("");
      setDLic("");
      loadData();
    }
  }

  const markers: MapMarker[] = [
    ...trucks.map((t) => ({
      id: `truck-${t.id}`,
      label: `Truck ${t.registration_number}`,
      sublabel: `${t.agency_name} • Driver: ${t.driver_name || "Unassigned"} • ${formatKg(t.total_weight_kg)}`,
      latitude: t.latitude,
      longitude: t.longitude,
      kind: "truck" as const,
    })),
    ...locations.map((l) => ({
      id: `loc-${l.id}`,
      label: l.name,
      sublabel: `${l.county} Collection Hub`,
      latitude: l.latitude,
      longitude: l.longitude,
      kind: "location" as const,
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Truck &amp; Driver Management</h1>
          <p className="text-xs text-gray-500 mt-1">
            Collection fleet capacity, driver assignments, haulage performance, and GPS telemetry map
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setModal("driver")}
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4 text-emerald-700" /> Add Driver
          </button>
          <button
            onClick={() => setModal("truck")}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Register Truck
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* GPS & Hubs Map */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-sm text-gray-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-600" /> Kenya Fleet GPS &amp; Collection Locations Map
          </h2>
          <span className="text-xs text-gray-500">Click any marker for telemetry details</span>
        </div>
        <LeafletMap markers={markers} />
      </div>

      {/* Fleet Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center gap-2">
          <Truck className="w-4 h-4 text-green-900" />
          <h2 className="font-bold text-sm text-gray-900">Registered Collection Trucks ({trucks.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b border-gray-200">
              <tr>
                <th className="text-left p-3.5">Vehicle Reg</th>
                <th className="text-left p-3.5">Assigned Driver</th>
                <th className="text-left p-3.5">Agency</th>
                <th className="text-right p-3.5">Capacity</th>
                <th className="text-left p-3.5">Status</th>
                <th className="text-left p-3.5">Last Collection</th>
                <th className="text-right p-3.5">Trips</th>
                <th className="text-right p-3.5">Total Weight</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {trucks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="p-3.5 font-bold text-green-950">
                    {t.registration_number}
                    {t.gps_device_id && (
                      <span className="block text-[10px] font-mono text-sky-700">{t.gps_device_id}</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <p className="font-medium text-gray-900">{t.driver_name || "Unassigned"}</p>
                    <p className="text-xs text-gray-500">{t.driver_ref} {t.driver_phone ? `• ${t.driver_phone}` : ""}</p>
                  </td>
                  <td className="p-3.5 text-gray-700">{t.agency_name}</td>
                  <td className="p-3.5 text-right">{formatKg(t.capacity_kg)}</td>
                  <td className="p-3.5">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${t.operational_status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                      {t.operational_status}
                    </span>
                  </td>
                  <td className="p-3.5 text-xs text-gray-600">{formatDateTimeKE(t.last_collection_at)}</td>
                  <td className="p-3.5 text-right">{t.total_trips}</td>
                  <td className="p-3.5 text-right font-bold text-green-900">{formatKg(t.total_weight_kg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      {modal === "truck" && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveTruck} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Register Collection Truck</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Collection Agency</label>
              <select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Registration Plate (e.g. KDN 305A)</label>
              <input required value={regNo} onChange={(e) => setRegNo(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm uppercase" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Assigned Driver</label>
              <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="">Unassigned</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name} ({d.national_id_or_ref})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Capacity (kg)</label>
                <input type="number" required value={capacityKg} onChange={(e) => setCapacityKg(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">GPS Tracker ID (Opt.)</label>
                <input value={gpsId} onChange={(e) => setGpsId(e.target.value)} placeholder="GPS-KE-..." className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">Save Truck</button>
          </form>
        </div>
      )}

      {modal === "driver" && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveDriver} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Register Driver</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Agency</label>
              <select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input required value={dName} onChange={(e) => setDName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">National ID / Ref</label>
                <input required value={dRef} onChange={(e) => setDRef(e.target.value)} placeholder="ID-..." className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Driving License</label>
                <input required value={dLic} onChange={(e) => setDLic(e.target.value)} placeholder="DL-KE-..." className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input required value={dPhone} onChange={(e) => setDPhone(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">Save Driver</button>
          </form>
        </div>
      )}
    </div>
  );
}
