"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Inbox,
  Plus,
  X,
  MapPin,
  Phone,
  CalendarDays,
  Scale,
  Send,
  CheckCircle2,
  XCircle,
  Ban,
  PackageCheck,
  MessageSquare,
  Clock,
  Building2,
} from "lucide-react";
import { formatDateKE, formatDateTimeKE, formatKg } from "@/lib/format";
import {
  REQUEST_TYPE_LABELS,
  REQUEST_TYPE_HELP,
  STATUS_LABELS,
  LOGISTICS_TYPES,
  type RequestType,
  type RequestStatus,
} from "@/lib/requests";

interface RequestItem {
  id: number;
  request_ref: string;
  request_type: RequestType;
  title: string;
  description: string | null;
  requester_role: string;
  requester_name: string;
  requester_phone: string | null;
  plastic_category_code: string | null;
  category_name: string | null;
  estimated_weight_kg: number | null;
  location: string | null;
  preferred_date: string | null;
  status: RequestStatus;
  responding_org_name: string | null;
  response_message: string | null;
  scheduled_date: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
  reply_count: number;
  declined_by_me: number;
}

interface Message {
  id: number;
  sender_name: string;
  sender_role: string;
  sender_org_id: number | null;
  message: string;
  kind: "REPLY" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "COMPLETED";
  created_at: string;
}

interface Perms {
  canAccept: boolean;
  canDecline: boolean;
  canComplete: boolean;
  canCancel: boolean;
  canReply: boolean;
}

interface ListResponse {
  requests: RequestItem[];
  counts: Record<string, number>;
  categories: Array<{ code: string; name: string }>;
  defaultLocation: string;
  allowedTypes: RequestType[];
  canCreate: boolean;
  canRespond: boolean;
}

const STATUS_STYLES: Record<RequestStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800",
  DECLINED: "bg-red-100 text-red-700",
  CANCELLED: "bg-slate-200 text-slate-600",
  COMPLETED: "bg-sky-100 text-sky-800",
};

// SQLite datetime('now') is UTC without a zone marker; make the browser treat it as UTC
function utc(s: string | null | undefined): string | null {
  if (!s) return null;
  return /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : s.replace(" ", "T") + "Z";
}

function todayInputValue(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export default function RequestsPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | RequestStatus>("");
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/requests");
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/requests")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        if (d) setData(d);
        setLoading(false);
      });
    const h = (e: Event) => {
      const t = (e as CustomEvent).detail?.type as string | undefined;
      if (t === "REQUEST_CREATED" || t === "REQUEST_UPDATED") load();
    };
    window.addEventListener("twende:realtime", h);
    // Polling fallback: on serverless hosting the live stream can drop or hit another instance
    const poll = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(poll);
      window.removeEventListener("twende:realtime", h);
    };
  }, [load]);

  const visible = useMemo(
    () => (data?.requests ?? []).filter((r) => !statusFilter || r.status === statusFilter),
    [data, statusFilter]
  );

  const isRecycler = !!data?.canRespond;
  const isRequester = !!data?.canCreate;

  const tabs: Array<{ key: "" | RequestStatus; label: string }> = [
    { key: "", label: "All" },
    { key: "PENDING", label: isRecycler ? "Open" : "Awaiting response" },
    { key: "ACCEPTED", label: "Accepted" },
    { key: "COMPLETED", label: "Completed" },
    { key: "DECLINED", label: "Declined" },
    { key: "CANCELLED", label: "Cancelled" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Service Requests</h1>
          <p className="text-xs text-gray-500 mt-1">
            {isRecycler
              ? "Requests from customers and collection agencies. Accept to confirm a date, or decline with a reason."
              : isRequester
              ? "Ask recycling companies for a pickup, a delivery slot or a product quote and track their replies."
              : "All requests across the platform."}
          </p>
        </div>
        {isRequester && (
          <button
            onClick={() => setShowNew(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> New Request
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const count = t.key ? data?.counts[t.key] ?? 0 : data?.requests.length ?? 0;
          return (
            <button
              key={t.key || "ALL"}
              onClick={() => setStatusFilter(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                statusFilter === t.key ? "bg-green-900 text-white" : "bg-white border border-gray-200 text-gray-700"
              }`}
            >
              {t.label}
              <span
                className={`px-1.5 rounded text-[10px] ${
                  statusFilter === t.key ? "bg-white/20" : "bg-slate-100 text-gray-500"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-500">Loading requests…</div>
        ) : visible.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center">
            <Inbox className="w-8 h-8 mx-auto text-gray-300" />
            <p className="mt-2 text-sm font-semibold text-gray-700">No requests here yet</p>
            <p className="text-xs text-gray-500 mt-1">
              {isRequester ? "Use “New Request” to ask a recycling company for help." : "New requests will appear here in real time."}
            </p>
          </div>
        ) : (
          visible.map((r) => (
            <button
              key={r.id}
              onClick={() => setOpenId(r.id)}
              className="w-full text-left bg-white rounded-2xl border border-gray-200 shadow-sm hover:border-emerald-400 transition p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-green-900">{r.request_ref}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-gray-600">
                      {REQUEST_TYPE_LABELS[r.request_type]}
                    </span>
                  </div>
                  <p className="font-bold text-gray-900 mt-1">{r.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {isRecycler || !isRequester ? `${r.requester_name} · ` : ""}
                    {formatDateTimeKE(utc(r.created_at))}
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${STATUS_STYLES[r.status]}`}>
                  {r.declined_by_me && r.status === "PENDING" ? "Declined by you" : STATUS_LABELS[r.status]}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-xs text-gray-600">
                {r.estimated_weight_kg ? (
                  <span className="flex items-center gap-1"><Scale className="w-3.5 h-3.5 text-gray-400" />{formatKg(r.estimated_weight_kg)} {r.category_name ?? ""}</span>
                ) : null}
                {r.location && (
                  <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-gray-400" />{r.location}</span>
                )}
                {r.preferred_date && (
                  <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5 text-gray-400" />Wanted {formatDateKE(r.preferred_date)}</span>
                )}
                {r.reply_count > 0 && (
                  <span className="flex items-center gap-1"><MessageSquare className="w-3.5 h-3.5 text-gray-400" />{r.reply_count} {r.reply_count === 1 ? "reply" : "replies"}</span>
                )}
              </div>

              {r.status === "ACCEPTED" && (
                <p className="mt-3 text-xs bg-emerald-50 text-emerald-900 rounded-lg px-3 py-2">
                  <strong>{r.responding_org_name}</strong> accepted
                  {r.scheduled_date ? <> · scheduled <strong>{formatDateKE(r.scheduled_date)}</strong></> : null}
                </p>
              )}
              {r.status === "DECLINED" && r.response_message && (
                <p className="mt-3 text-xs bg-red-50 text-red-800 rounded-lg px-3 py-2">Reason: {r.response_message}</p>
              )}
            </button>
          ))
        )}
      </div>

      {showNew && data && (
        <NewRequestModal
          allowedTypes={data.allowedTypes}
          categories={data.categories}
          defaultLocation={data.defaultLocation}
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            load();
            setOpenId(id);
          }}
        />
      )}

      {openId !== null && (
        <RequestDrawer
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

/* ----------------------------- New request ----------------------------- */

function NewRequestModal({
  allowedTypes,
  categories,
  defaultLocation,
  onClose,
  onCreated,
}: {
  allowedTypes: RequestType[];
  categories: Array<{ code: string; name: string }>;
  defaultLocation: string;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const [type, setType] = useState<RequestType>(allowedTypes[0]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [weight, setWeight] = useState("");
  const [location, setLocation] = useState(defaultLocation);
  const [date, setDate] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const logistics = LOGISTICS_TYPES.includes(type);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestType: type,
        title,
        description,
        plasticCategoryCode: category,
        estimatedWeightKg: weight,
        location,
        preferredDate: date,
        phone,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error || "Could not submit the request.");
    onCreated(body.request.id);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form onSubmit={submit} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b pb-2">
          <h3 className="font-bold flex items-center gap-2"><Inbox className="w-4 h-4" /> New Request</h3>
          <button type="button" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {allowedTypes.length > 1 ? (
          <div className="grid gap-2">
            {allowedTypes.map((t) => (
              <label
                key={t}
                className={`flex items-start gap-2 p-3 rounded-xl border cursor-pointer ${
                  type === t ? "border-emerald-600 bg-emerald-50" : "border-gray-200"
                }`}
              >
                <input type="radio" name="type" checked={type === t} onChange={() => setType(t)} className="mt-1" />
                <span>
                  <span className="block text-sm font-semibold">{REQUEST_TYPE_LABELS[t]}</span>
                  <span className="block text-xs text-gray-500">{REQUEST_TYPE_HELP[t]}</span>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-xs bg-emerald-50 text-emerald-900 rounded-lg px-3 py-2">
            <strong>{REQUEST_TYPE_LABELS[type]}</strong> — {REQUEST_TYPE_HELP[type]}
          </p>
        )}

        <div>
          <label className="block text-xs font-semibold mb-1">Title</label>
          <input
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === "PLASTIC_AVAILABILITY"
                ? "e.g. 800 kg of PET bottles available"
                : type === "PRODUCT_ENQUIRY"
                ? "e.g. Quote for 40 recycled benches"
                : "e.g. 800 kg of PET bottles"
            }
            className="w-full px-3 py-2 border rounded-xl text-sm"
          />
        </div>

        {(logistics || type === "PLASTIC_AVAILABILITY" || type === "PRODUCT_ENQUIRY") && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Plastic type{logistics ? "" : " (optional)"}</label>
              <select
                required={logistics}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm bg-white"
              >
                <option value="">Select…</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Estimated weight (kg){logistics ? "" : " (optional)"}</label>
              <input
                required={logistics}
                type="number"
                min="1"
                step="any"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />
            </div>
          </div>
        )}

        {logistics && (
          <>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {type === "WASTE_PICKUP" ? "Pickup location" : "Where is the load coming from?"}
              </label>
              <input required value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Preferred date</label>
                <input required type="date" min={todayInputValue()} value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Contact phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254 7…" className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-semibold mb-1">Details (optional)</label>
          <textarea
            rows={3}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Access instructions, how the waste is packed, quantities, anything the recycler should know…"
            className="w-full px-3 py-2 border rounded-xl text-sm"
          />
        </div>

        {error && <p className="text-xs font-semibold text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

        <button
          disabled={busy}
          type="submit"
          className="w-full py-2.5 rounded-xl bg-green-900 hover:bg-green-800 disabled:opacity-60 text-white text-sm font-semibold"
        >
          {busy ? "Sending…" : "Send to recycling companies"}
        </button>
      </form>
    </div>
  );
}

/* ----------------------------- Detail drawer ----------------------------- */

function RequestDrawer({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [req, setReq] = useState<RequestItem | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [perms, setPerms] = useState<Perms | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"" | "accept" | "decline" | "complete" | "cancel">("");
  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [reply, setReply] = useState("");
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/requests/${id}`);
    if (res.status === 404) return setNotFound(true);
    if (!res.ok) return;
    const d = await res.json();
    setReq(d.request);
    setMessages(d.messages);
    setPerms(d.permissions);
  }, [id]);

  useEffect(() => {
    let alive = true;
    fetch(`/api/requests/${id}`).then(async (res) => {
      if (!alive) return;
      if (res.status === 404) return setNotFound(true);
      if (!res.ok) return;
      const d = await res.json();
      if (!alive) return;
      setReq(d.request);
      setMessages(d.messages);
      setPerms(d.permissions);
    });
    const h = (e: Event) => {
      const t = (e as CustomEvent).detail?.type as string | undefined;
      if (t === "REQUEST_UPDATED") load();
    };
    window.addEventListener("twende:realtime", h);
    const poll = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(poll);
      window.removeEventListener("twende:realtime", h);
    };
  }, [id, load]);

  async function act(action: string, message: string, scheduledDate?: string) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, message, scheduledDate }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(d.error || "Something went wrong.");
      load(); // state may have changed under us (e.g. someone else accepted first)
      onChanged();
      return;
    }
    setReq(d.request);
    setMessages(d.messages);
    setPerms(d.permissions);
    setMode("");
    setText("");
    setDate("");
    setReply("");
    onChanged();
  }

  const logistics = req ? LOGISTICS_TYPES.includes(req.request_type) : false;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="bg-slate-50 w-full max-w-xl h-full overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b px-5 py-3 flex items-center justify-between">
          <div>
            <p className="font-mono text-[11px] font-bold text-green-900">{req?.request_ref ?? "…"}</p>
            <p className="text-xs text-gray-500">{req ? REQUEST_TYPE_LABELS[req.request_type] : ""}</p>
          </div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {notFound ? (
          <p className="p-8 text-center text-sm text-gray-500">This request is no longer available.</p>
        ) : !req ? (
          <p className="p-8 text-center text-sm text-gray-500">Loading…</p>
        ) : (
          <div className="p-5 space-y-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold text-gray-900">{req.title}</h2>
                <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${STATUS_STYLES[req.status]}`}>
                  {STATUS_LABELS[req.status]}
                </span>
              </div>
              {req.description && <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap">{req.description}</p>}
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-4 grid grid-cols-2 gap-3 text-xs">
              <Info icon={<Building2 className="w-3.5 h-3.5" />} label="Requested by" value={req.requester_name} />
              <Info icon={<Phone className="w-3.5 h-3.5" />} label="Contact" value={req.requester_phone || "—"} />
              {req.estimated_weight_kg ? (
                <Info icon={<Scale className="w-3.5 h-3.5" />} label="Estimated load" value={`${formatKg(req.estimated_weight_kg)} ${req.category_name ?? ""}`} />
              ) : null}
              {req.location && <Info icon={<MapPin className="w-3.5 h-3.5" />} label="Location" value={req.location} />}
              {req.preferred_date && <Info icon={<CalendarDays className="w-3.5 h-3.5" />} label="Preferred date" value={formatDateKE(req.preferred_date)} />}
              <Info icon={<Clock className="w-3.5 h-3.5" />} label="Submitted" value={formatDateTimeKE(utc(req.created_at))} />
            </div>

            {req.status === "ACCEPTED" && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
                <p className="font-bold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Accepted by {req.responding_org_name}</p>
                {req.scheduled_date && <p className="text-xs mt-1">Scheduled for <strong>{formatDateKE(req.scheduled_date)}</strong></p>}
              </div>
            )}
            {req.status === "DECLINED" && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-900">
                <p className="font-bold flex items-center gap-1.5"><XCircle className="w-4 h-4" /> Declined</p>
                <p className="text-xs mt-1">All recycling companies have declined this request. You can submit a new one with changes.</p>
              </div>
            )}

            {/* Conversation */}
            <div>
              <h3 className="text-xs font-bold uppercase text-gray-500 mb-2">Conversation</h3>
              <div className="space-y-2">
                {messages.length === 0 && (
                  <p className="text-xs text-gray-400 bg-white rounded-xl border border-dashed border-gray-200 p-4 text-center">
                    No replies yet.
                  </p>
                )}
                {messages.map((m) => (
                  <MessageBubble key={m.id} m={m} />
                ))}
              </div>
            </div>

            {error && <p className="text-xs font-semibold text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

            {/* Actions */}
            {perms && (
              <div className="space-y-3">
                {(perms.canAccept || perms.canDecline) && mode === "" && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => { setMode("accept"); setError(""); }}
                      disabled={!perms.canAccept}
                      className="py-2.5 rounded-xl bg-green-900 hover:bg-green-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Accept
                    </button>
                    <button
                      onClick={() => { setMode("decline"); setError(""); }}
                      disabled={!perms.canDecline}
                      className="py-2.5 rounded-xl bg-white border border-red-300 text-red-700 hover:bg-red-50 text-sm font-semibold flex items-center justify-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" /> Decline
                    </button>
                  </div>
                )}

                {mode === "accept" && (
                  <div className="bg-white rounded-xl border border-emerald-300 p-4 space-y-3">
                    <p className="text-sm font-bold">Accept this request</p>
                    {logistics && (
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Date you can {req.request_type === "WASTE_PICKUP" ? "collect" : "receive the load"}
                        </label>
                        <input
                          type="date"
                          min={todayInputValue()}
                          value={date}
                          onChange={(e) => setDate(e.target.value)}
                          className="w-full px-3 py-2 border rounded-xl text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold mb-1">Reply to the requester</label>
                      <textarea
                        rows={3}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Time window, driver contact, price, what to prepare…"
                        className="w-full px-3 py-2 border rounded-xl text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setMode("")} className="px-4 py-2 rounded-xl border text-sm font-semibold">Back</button>
                      <button
                        disabled={busy || (logistics && !date)}
                        onClick={() => act("accept", text, date)}
                        className="flex-1 py-2 rounded-xl bg-green-900 disabled:opacity-60 text-white text-sm font-semibold"
                      >
                        {busy ? "Sending…" : "Confirm & send reply"}
                      </button>
                    </div>
                  </div>
                )}

                {mode === "decline" && (
                  <div className="bg-white rounded-xl border border-red-300 p-4 space-y-3">
                    <p className="text-sm font-bold">Decline this request</p>
                    <textarea
                      rows={3}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Reason (required) — e.g. outside our service area, load too small, plastic type not accepted"
                      className="w-full px-3 py-2 border rounded-xl text-sm"
                    />
                    <div className="flex gap-2">
                      <button onClick={() => setMode("")} className="px-4 py-2 rounded-xl border text-sm font-semibold">Back</button>
                      <button
                        disabled={busy || !text.trim()}
                        onClick={() => act("decline", text)}
                        className="flex-1 py-2 rounded-xl bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
                      >
                        {busy ? "Sending…" : "Decline & notify requester"}
                      </button>
                    </div>
                  </div>
                )}

                {perms.canReply && mode === "" && (
                  <div className="bg-white rounded-xl border border-gray-200 p-3">
                    <textarea
                      rows={2}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Write a reply…"
                      className="w-full px-3 py-2 border rounded-xl text-sm"
                    />
                    <div className="flex justify-end mt-2">
                      <button
                        disabled={busy || !reply.trim()}
                        onClick={() => act("reply", reply)}
                        className="px-4 py-2 rounded-xl bg-green-900 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Send reply
                      </button>
                    </div>
                  </div>
                )}

                {mode === "" && (perms.canComplete || perms.canCancel) && (
                  <div className="flex gap-2">
                    {perms.canComplete && (
                      <button
                        disabled={busy}
                        onClick={() => act("complete", "")}
                        className="flex-1 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <PackageCheck className="w-4 h-4" /> Mark completed
                      </button>
                    )}
                    {perms.canCancel && (
                      <button
                        onClick={() => setMode("cancel")}
                        className="flex-1 py-2 rounded-xl bg-white border border-gray-300 text-gray-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Ban className="w-4 h-4" /> Cancel request
                      </button>
                    )}
                  </div>
                )}

                {mode === "cancel" && (
                  <div className="bg-white rounded-xl border border-gray-300 p-4 space-y-3">
                    <p className="text-sm font-bold">Cancel this request?</p>
                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Reason (optional)"
                      className="w-full px-3 py-2 border rounded-xl text-sm"
                    />
                    <div className="flex gap-2">
                      <button onClick={() => setMode("")} className="px-4 py-2 rounded-xl border text-sm font-semibold">Keep it</button>
                      <button
                        disabled={busy}
                        onClick={() => act("cancel", text)}
                        className="flex-1 py-2 rounded-xl bg-slate-800 text-white text-sm font-semibold"
                      >
                        Yes, cancel request
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <p className="text-gray-400 flex items-center gap-1 uppercase text-[10px] font-semibold">{icon}{label}</p>
      <p className="font-semibold text-gray-800 mt-0.5">{value}</p>
    </div>
  );
}

function MessageBubble({ m }: { m: Message }) {
  const fromRecycler = m.sender_role === "RECYCLING_COMPANY";
  const kindStyle: Record<Message["kind"], string> = {
    REPLY: fromRecycler ? "bg-white border-gray-200" : "bg-emerald-50 border-emerald-200",
    ACCEPTED: "bg-emerald-100 border-emerald-300",
    DECLINED: "bg-red-50 border-red-200",
    CANCELLED: "bg-slate-100 border-slate-300",
    COMPLETED: "bg-sky-50 border-sky-200",
  };
  const kindLabel: Record<Message["kind"], string> = {
    REPLY: "",
    ACCEPTED: "Accepted",
    DECLINED: "Declined",
    CANCELLED: "Cancelled",
    COMPLETED: "Completed",
  };
  return (
    <div className={`rounded-xl border p-3 ${kindStyle[m.kind]}`}>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-gray-800">
          {m.sender_name}
          <span className="font-normal text-gray-500"> · {fromRecycler ? "Recycling company" : m.sender_role === "COLLECTION_AGENCY" ? "Collection agency" : m.sender_role === "CUSTOMER" ? "Customer" : "Admin"}</span>
        </span>
        <span className="text-gray-400">{formatDateTimeKE(utc(m.created_at))}</span>
      </div>
      {kindLabel[m.kind] && <p className="text-[10px] font-bold uppercase mt-1 text-gray-600">{kindLabel[m.kind]}</p>}
      <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap">{m.message}</p>
    </div>
  );
}
