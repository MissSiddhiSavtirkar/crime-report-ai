import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Siren, ArrowLeft, Lock, WifiOff, MapPin, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, Empty, Pill } from "@/components/common";
import { MapView, isStale } from "@/components/MapView";
import { EvidenceList } from "@/components/EvidenceItem";
import { DetailRow } from "@/pages/citizen/ReportDetail";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const ACTIONS = ["Acknowledged", "Response assigned", "Dispatched", "Arrived", "Resolved", "Cancelled"];
const ago = (iso) => (iso ? `${Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000))}s ago` : "no location yet");

export const ConnBadge = ({ s }) => {
  if (s.status !== "active") {
    if (s.case_resolved) return <Pill className="bg-emerald-50 text-emerald-700">Case resolved</Pill>;
    return s.safety_status === "confirmed" ? <Pill className="bg-emerald-50 text-emerald-700">Ended · safety confirmed</Pill>
      : <Pill className="bg-amber-50 text-amber-700">Ended · safety unconfirmed</Pill>;
  }
  const t = s.last_location?.server_ts;
  if (!t) return <Pill className="bg-amber-50 text-amber-700">Awaiting location</Pill>;
  return isStale(t, 90) ? <Pill className="bg-red-50 text-red-700"><WifiOff className="h-3 w-3" />Connection lost · last known</Pill> : <Pill className="bg-emerald-50 text-emerald-700">Live</Pill>;
};

export function EmergencyPanel({ rows, base = "/police/emergencies" }) {
  return (
    <Card className="p-4 border-red-200" data-testid="police-emergency-panel">
      <div className="flex items-center gap-2 mb-3"><Siren className="h-5 w-5 text-red-600" /><h2 className="font-bold text-blue-950">Active SOS alerts</h2>
        <Pill className="bg-red-600 text-white" data-testid="active-emergency-count">{rows?.length ?? 0}</Pill></div>
      {rows?.length === 0 && <p className="text-sm text-slate-500">No active emergencies for your station.</p>}
      <div className="space-y-2">
        {rows?.map((s) => (
          <Link key={s.id} to={`${base}/${s.id}`} data-testid="emergency-row" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border hover:border-red-300 bg-white">
            <div><p className="font-semibold text-blue-950">{s.citizen_name} · <span className="capitalize">{s.mode}</span> SOS</p>
              <p className="text-xs text-slate-500">Activated {fmtDate(s.started_at)} via {s.method} · location {ago(s.last_location?.server_ts)} · {s.evidence_count ?? 0} evidence item(s)</p></div>
            <div className="flex gap-2 items-center"><ConnBadge s={s} /><Pill className="bg-blue-50 text-blue-700">{s.response_status}</Pill></div>
          </Link>
        ))}
      </div>
    </Card>
  );
}

export const emState = (s) => {
  if (s.status === "active") return s.last_location?.server_ts && isStale(s.last_location.server_ts, 90) ? "connection_lost" : "active";
  if (s.case_resolved) return "resolved";
  return s.safety_status === "confirmed" ? "safe" : "unconfirmed";
};
const EM_FILTERS = { all: "All emergencies", active: "Active", connection_lost: "Connection lost", unconfirmed: "Ended · safety unconfirmed", safe: "Safety confirmed", resolved: "Resolved by station" };

export function EmergencyHistory() {
  const api = useApi();
  const [rows, setRows] = useState(null);
  const [f, setF] = useState("all");
  const [err, setErr] = useState("");
  const load = useCallback(() => api.get("/police/emergencies", { params: { scope: "all" } }).then(({ data }) => { setRows(data); setErr(""); }).catch((e) => setErr(errMsg(e))), [api]);
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === "visible" && load(), 10000); return () => clearInterval(t); }, [load]);
  const shown = (rows || []).filter((s) => f === "all" || emState(s) === f);
  return (
    <Card className="p-4" data-testid="police-emergency-history">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <h2 className="font-bold text-blue-950">Emergency history</h2>
        <select className="h-10 rounded-md border px-3 text-sm bg-white" value={f} onChange={(e) => setF(e.target.value)} data-testid="emergency-history-filter" aria-label="Filter emergencies">
          {Object.entries(EM_FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {err && <p className="text-sm text-red-700">Could not load emergencies: {err}</p>}
      {!rows && !err && <p className="text-sm text-slate-500">Loading…</p>}
      {rows && shown.length === 0 && <p className="text-sm text-slate-500">No emergencies in this category.</p>}
      <div className="space-y-2 max-h-[28rem] overflow-y-auto">
        {shown.map((s) => (
          <Link key={s.id} to={`/police/emergencies/${s.id}`} data-testid="emergency-history-row" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border hover:border-blue-300 bg-white">
            <div><p className="font-semibold text-blue-950">{s.citizen_name} · <span className="capitalize">{s.mode}</span> SOS</p>
              <p className="text-xs text-slate-500">{fmtDate(s.started_at)}{s.ended_at ? ` → ${fmtDate(s.ended_at)}` : ""} · {s.evidence_count ?? 0} evidence · {s.response_status}</p></div>
            <ConnBadge s={s} />
          </Link>))}
      </div>
    </Card>
  );
}

export function AnalyticsCard({ a }) {
  if (!a) return null;
  const max = Math.max(1, ...a.categories.map((c) => c.count));
  return (
    <Card className="p-4" data-testid="police-analytics">
      <div className="flex items-center gap-2 mb-3"><BarChart3 className="h-5 w-5 text-blue-600" /><h2 className="font-bold text-blue-950">Station analytics</h2></div>
      <p className="text-sm text-slate-600 mb-3">Emergencies: {a.total_emergencies} total, {a.active_emergencies} active · Avg. time to acknowledge: {a.avg_ack_seconds != null ? `${a.avg_ack_seconds}s (${a.ack_samples} cases)` : "not enough data yet"}</p>
      {a.categories.length === 0 && <p className="text-sm text-slate-500">No assigned reports yet.</p>}
      <div className="space-y-1.5">{a.categories.map((c) => (
        <div key={c.category} className="grid grid-cols-[130px_1fr_32px] items-center gap-2 text-sm"><span className="truncate">{c.category}</span>
          <span className="h-2.5 rounded-full bg-blue-600" style={{ width: `${(c.count / max) * 100}%` }} /><span className="text-right font-semibold">{c.count}</span></div>))}</div>
    </Card>
  );
}

export function EmergencyMapBlock({ s }) {
  const loc = s.last_location;
  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2"><MapPin className="h-5 w-5 text-red-600" /><span className="font-bold text-blue-950">Location</span><ConnBadge s={s} /></div>
      {loc ? <p className="text-sm text-slate-600" data-testid="emergency-last-location">{isStale(loc.server_ts) ? "Last known" : "Latest"}: {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)} · ±{Math.round(loc.accuracy || 0)} m · updated {fmtDate(loc.server_ts)}</p>
        : <p className="text-sm text-slate-500">{s.share_location ? "No GPS fix received yet." : "Citizen has turned off location sharing."}</p>}
      {s.locations?.length > 0 && <MapView points={s.locations} height={340} />}
      <p className="text-xs text-slate-500">{s.locations?.length || 0} location points recorded.</p>
    </Card>
  );
}

export const EventList = ({ events }) => (
  <ul className="space-y-1.5 text-sm" data-testid="emergency-timeline">{[...(events || [])].reverse().map((e) => <li key={e.id}><span className="text-slate-500">{fmtDate(e.at)}</span> — {e.text}</li>)}</ul>
);

export default function PoliceEmergency() {
  const { id } = useParams();
  const api = useApi();
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => api.get(`/police/emergencies/${id}`).then(({ data }) => setS(data)).catch((e) => setErr(errMsg(e))), [api, id]);
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === "visible" && load(), 4000); return () => clearInterval(t); }, [load]);
  const act = async (action) => {
    try { await api.post(`/police/emergencies/${id}/response`, { action, note: note.trim() || null }); toast.success(`Recorded: ${action}`); setNote(""); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  if (err) return <Card><Empty title="Emergency not available">{err}</Empty></Card>;
  if (!s) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4" data-testid="police-emergency-detail">
      <Link to="/police" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600" data-testid="emergency-back"><ArrowLeft className="h-4 w-4" />Command Center</Link>
      <Card className="p-5 border-red-200">
        <p className="text-xl font-bold text-red-700">{s.mode === "silent" ? "Silent" : "Normal"} SOS · {s.status === "active" ? "ACTIVE" : `Ended ${fmtDate(s.ended_at)}`}</p>
        <p className="text-sm text-slate-600">Activated {fmtDate(s.started_at)} via {s.method} · Current response: <b data-testid="emergency-response-status">{s.response_status}</b></p>
        <div className="mt-2"><ConnBadge s={s} /></div>
      </Card>
      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4 items-start">
        <div className="space-y-4">
          <EmergencyMapBlock s={s} />
          <Card className="p-4"><p className="font-bold text-blue-950 mb-2">Emergency timeline</p><EventList events={s.events} /></Card>
          <Card className="p-4"><p className="font-bold text-blue-950 mb-2">Emergency evidence ({s.evidence.length})</p>
            {s.recording?.status === "interrupted" && <p className="text-sm text-amber-700 mb-2">Recording interrupted — audio may be incomplete.</p>}
            <EvidenceList items={s.evidence} empty="No audio or files backed up for this emergency." /></Card>
        </div>
        <div className="space-y-4">
          <Card className="p-4 border-amber-200">
            <p className="font-bold text-blue-950">Citizen</p>
            <p className="text-xs text-amber-700 flex items-center gap-1 mb-2"><Lock className="h-3 w-3" />Confidential · access is logged</p>
            <DetailRow k="Name" v={s.citizen.full_name} /><DetailRow k="Mobile" v={s.citizen.mobile} /><DetailRow k="Email" v={s.citizen.email} /><DetailRow k="Language" v={s.citizen.language} />
            <p className="text-xs text-slate-500 mt-2">Guardian alerts: {s.alerts_summary.length ? s.alerts_summary.map((a) => a.status).join(", ") : "none"}</p>
          </Card>
          <Card className="p-4 space-y-3" data-testid="emergency-actions">
            <p className="font-bold text-blue-950">Record response action</p>
            <p className="text-xs text-slate-500">Demonstration records only. Nothing is dispatched automatically.</p>
            <Input className="h-11" placeholder="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="emergency-note" />
            <div className="grid grid-cols-2 gap-2">{ACTIONS.map((a) => (
              <Button key={a} variant={s.response_status === a ? "default" : "outline"} className="h-11" onClick={() => act(a)} data-testid={`emergency-action-${a.toLowerCase().replace(/\s+/g, "-")}`}>{a}</Button>))}</div>
          </Card>
        </div>
      </div>
    </div>
  );
}
