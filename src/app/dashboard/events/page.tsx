"use client";

import { useEffect, useState, useCallback } from "react";
import { Calendar, Plus, Users, MapPin, Award, X } from "lucide-react";
import { formatDateKE, formatKg } from "@/lib/format";

interface EventRow {
  id: number;
  event_code: string;
  name: string;
  event_type: string;
  event_date: string;
  venue: string;
  county: string;
  description: string;
  organizer: string;
  registered_volunteers: number;
  participating_volunteers: number;
  waste_collected_kg: number;
  plastic_categories_collected: string;
  status: string;
}

export default function CommunityEventsPage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [volunteers, setVolunteers] = useState<Array<{ id: number; full_name: string; county: string; total_events_attended: number; total_waste_collected_kg: number }>>([]);
  const [userRole, setUserRole] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [participateEvent, setParticipateEvent] = useState<EventRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState("");
  const [eventType, setEventType] = useState("Community clean-up campaigns");
  const [eventDate, setEventDate] = useState("");
  const [venue, setVenue] = useState("");
  const [county, setCounty] = useState("Nairobi");
  const [description, setDescription] = useState("");

  // Volunteer log form
  const [wasteKg, setWasteKg] = useState("0");
  const [volNotes, setVolNotes] = useState("");

  const loadData = useCallback(async () => {
    const [evRes, meRes] = await Promise.all([fetch("/api/events/community"), fetch("/api/auth/me")]);
    if (evRes.ok) {
      const data = await evRes.json();
      setEvents(data.events);
      setVolunteers(data.volunteers);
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

  const canCreate = ["SUPER_ADMIN", "RECYCLING_COMPANY", "ENVIRONMENTAL_ORG"].includes(userRole);

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/events/community", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_EVENT", name, eventType, eventDate, venue, county, description }),
    });
    if (res.ok) {
      setFeedback(`Created community event: ${name}`);
      setShowCreate(false);
      setName("");
      setVenue("");
      setDescription("");
      loadData();
    }
  }

  async function handleRegisterOrLog(e: React.FormEvent) {
    e.preventDefault();
    if (!participateEvent) return;
    const res = await fetch("/api/events/community", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "REGISTER_VOLUNTEER",
        eventId: participateEvent.id,
        wasteContributedKg: Number(wasteKg || 0),
        notes: volNotes,
      }),
    });
    if (res.ok) {
      setFeedback(`Participation recorded for ${participateEvent.name}!`);
      setParticipateEvent(null);
      setWasteKg("0");
      setVolNotes("");
      loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Community Events &amp; Volunteer Engagement</h1>
          <p className="text-xs text-gray-500 mt-1">
            Clean-up drives, school awareness campaigns, volunteer registration, and community waste contributions
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> Create Environmental Event
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {events.map((ev) => (
            <div key={ev.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold">
                  {ev.event_type}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${ev.status === "UPCOMING" ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-gray-700"}`}>
                  {ev.status}
                </span>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-lg">{ev.name}</h3>
                <p className="text-xs text-gray-500 flex items-center gap-3 mt-1">
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {formatDateKE(ev.event_date)}</span>
                  <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {ev.venue} ({ev.county})</span>
                </p>
              </div>
              <p className="text-xs text-gray-600">{ev.description}</p>
              <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl text-xs">
                <div>
                  <p className="text-gray-500">Registered</p>
                  <p className="font-bold text-gray-900">{ev.registered_volunteers} volunteers</p>
                </div>
                <div>
                  <p className="text-gray-500">Participated</p>
                  <p className="font-bold text-gray-900">{ev.participating_volunteers}</p>
                </div>
                <div>
                  <p className="text-gray-500">Waste Recovered</p>
                  <p className="font-bold text-emerald-700">{formatKg(ev.waste_collected_kg)}</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-gray-500">Organizer: {ev.organizer}</span>
                <button
                  onClick={() => setParticipateEvent(ev)}
                  className="px-3.5 py-1.5 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold"
                >
                  Register / Log Contribution
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Volunteer Leaderboard */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm h-fit space-y-4">
          <h2 className="font-bold text-sm text-gray-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-600" /> Active Community Volunteers ({volunteers.length})
          </h2>
          <div className="divide-y divide-gray-100">
            {volunteers.map((v) => (
              <div key={v.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-gray-900 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-gray-400" /> {v.full_name}
                  </p>
                  <p className="text-gray-500">{v.county} • {v.total_events_attended} events</p>
                </div>
                <span className="font-bold text-emerald-700">{formatKg(v.total_waste_collected_kg)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateEvent} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">Create Community Event</h3>
              <button type="button" onClick={() => setShowCreate(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Event Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Event Type</label>
                <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="Environmental Day">Environmental Day</option>
                  <option value="Community clean-up campaigns">Community clean-up campaigns</option>
                  <option value="Plastic collection drives">Plastic collection drives</option>
                  <option value="School environmental education">School environmental education</option>
                  <option value="Recycling awareness campaigns">Recycling awareness campaigns</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Event Date</label>
                <input type="date" required value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Venue</label>
                <input required value={venue} onChange={(e) => setVenue(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">County</label>
                <input required value={county} onChange={(e) => setCounty(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Publish Event
            </button>
          </form>
        </div>
      )}

      {participateEvent && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRegisterOrLog} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold">{participateEvent.name}</h3>
              <button type="button" onClick={() => setParticipateEvent(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Waste Contributed (kg, leave 0 if registering in advance)</label>
              <input type="number" min="0" step="0.5" value={wasteKg} onChange={(e) => setWasteKg(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Activity Notes</label>
              <input value={volNotes} onChange={(e) => setVolNotes(e.target.value)} placeholder="e.g. Sorting PET bottles at Zone B" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
              Confirm Registration / Log Contribution
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
