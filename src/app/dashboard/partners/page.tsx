"use client";

import { useEffect, useState } from "react";
import { Handshake, Plus, X } from "lucide-react";

interface PartnerRow {
  id: number;
  name: string;
  partner_type: string;
  contact_person: string;
  phone: string;
  email: string;
  county: string;
  contribution_summary: string;
  agreement_status: string;
  performance_score: number;
  activities_count: number;
}

export default function PartnersPage() {
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [partnerType, setPartnerType] = useState("Environmental organizations");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("+254 7");
  const [email, setEmail] = useState("");
  const [county, setCounty] = useState("Nairobi");
  const [contributionSummary, setContributionSummary] = useState("");

  async function load() {
    const res = await fetch("/api/partners");
    if (res.ok) {
      const data = await res.json();
      setPartners(data.partners);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/partners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, partnerType, contactPerson, phone, email, county, contributionSummary }),
    });
    if (res.ok) {
      setShowModal(false);
      setName("");
      setContributionSummary("");
      load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Partners &amp; Institutional Alliances</h1>
          <p className="text-xs text-gray-500 mt-1">
            Government agencies, environmental organizations, sponsors, collection companies, and community groups
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" /> Add Partner
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {partners.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 text-xs font-semibold">
                {p.partner_type}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                {p.agreement_status}
              </span>
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-base">{p.name}</h3>
              <p className="text-xs text-gray-500">{p.county} • {p.contact_person}</p>
            </div>
            <p className="text-xs text-gray-700 bg-slate-50 p-3 rounded-xl border border-gray-100">
              {p.contribution_summary}
            </p>
            <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
              <span className="text-gray-500">{p.activities_count} joint activities</span>
              <span className="font-bold text-emerald-700">Score: {p.performance_score}%</span>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold flex items-center gap-2"><Handshake className="w-4 h-4" /> Add Strategic Partner</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Organization Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Partner Category</label>
              <select value={partnerType} onChange={(e) => setPartnerType(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="Government agencies">Government agencies</option>
                <option value="Environmental organizations">Environmental organizations</option>
                <option value="Recycling partners">Recycling partners</option>
                <option value="Collection companies">Collection companies</option>
                <option value="Sponsors">Sponsors</option>
                <option value="Community organizations">Community organizations</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Contact Person</label>
                <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">County</label>
                <input value={county} onChange={(e) => setCounty(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Contribution &amp; Agreement Summary</label>
              <textarea rows={2} required value={contributionSummary} onChange={(e) => setContributionSummary(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Save Partner
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
