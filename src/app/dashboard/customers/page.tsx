"use client";

import { useEffect, useState } from "react";
import { Users, Plus, X, MapPin, Phone } from "lucide-react";
import { formatDateKE, formatKES } from "@/lib/format";

interface CustomerRow {
  id: number;
  customer_code: string;
  name: string;
  contact_person: string | null;
  phone: string;
  email: string | null;
  physical_location: string;
  category: string;
  total_purchases_kes: number;
  outstanding_balance_kes: number;
  registration_date: string;
  orders_count: number;
  products_purchased_list: string | null;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [catFilter, setCatFilter] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("+254 7");
  const [email, setEmail] = useState("");
  const [physicalLocation, setPhysicalLocation] = useState("");
  const [category, setCategory] = useState("Schools");

  async function load() {
    const res = await fetch("/api/customers");
    if (res.ok) {
      const data = await res.json();
      setCustomers(data.customers);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, contactPerson, phone, email, physicalLocation, category }),
    });
    if (res.ok) {
      setShowModal(false);
      setName("");
      setContactPerson("");
      setEmail("");
      setPhysicalLocation("");
      load();
    }
  }

  const filtered = catFilter ? customers.filter((c) => c.category === catFilter) : customers;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Customers Management</h1>
          <p className="text-xs text-gray-500 mt-1">
            Schools, hotels, homes, businesses, and institutions purchasing recycled plastic products
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" /> Register Customer
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {["", "Schools", "Hotels", "Homes", "Businesses", "Institutions", "Other customers"].map((c) => (
          <button
            key={c || "ALL"}
            onClick={() => setCatFilter(c)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              catFilter === c ? "bg-green-900 text-white" : "bg-white border border-gray-200 text-gray-700"
            }`}
          >
            {c || "All Categories"}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
              <tr>
                <th className="text-left p-3.5">ID</th>
                <th className="text-left p-3.5">Customer / Business</th>
                <th className="text-left p-3.5">Category</th>
                <th className="text-left p-3.5">Contact &amp; Location</th>
                <th className="text-left p-3.5">Products Purchased</th>
                <th className="text-right p-3.5">Total Purchases</th>
                <th className="text-right p-3.5">Balance</th>
                <th className="text-left p-3.5">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="p-3.5 font-mono text-xs font-bold text-green-900">{c.customer_code}</td>
                  <td className="p-3.5">
                    <p className="font-semibold text-gray-900">{c.name}</p>
                    <p className="text-xs text-gray-500">{c.contact_person}</p>
                  </td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold">
                      {c.category}
                    </span>
                  </td>
                  <td className="p-3.5 text-xs">
                    <p className="flex items-center gap-1"><Phone className="w-3 h-3 text-gray-400" /> {c.phone}</p>
                    <p className="flex items-center gap-1 text-gray-500 mt-0.5"><MapPin className="w-3 h-3 text-gray-400" /> {c.physical_location}</p>
                  </td>
                  <td className="p-3.5 text-xs text-gray-600 max-w-xs truncate">
                    {c.products_purchased_list || "No orders yet"}
                  </td>
                  <td className="p-3.5 text-right font-bold">{formatKES(c.total_purchases_kes)}</td>
                  <td className="p-3.5 text-right font-semibold text-amber-700">{formatKES(c.outstanding_balance_kes)}</td>
                  <td className="p-3.5 text-xs text-gray-500">{formatDateKE(c.registration_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold flex items-center gap-2"><Users className="w-4 h-4" /> Register Customer</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Customer / Business Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="Schools">Schools</option>
                  <option value="Hotels">Hotels</option>
                  <option value="Homes">Homes</option>
                  <option value="Businesses">Businesses</option>
                  <option value="Institutions">Institutions</option>
                  <option value="Other customers">Other customers</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Contact Person</label>
                <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Telephone</label>
                <input required value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Physical Location</label>
              <input required value={physicalLocation} onChange={(e) => setPhysicalLocation(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Save Customer
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
