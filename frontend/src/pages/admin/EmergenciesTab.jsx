import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Plug, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, NativeSelect, Empty, Pill } from "@/components/common";
import { EmergencyMapBlock, EventList, ConnBadge } from "@/pages/police/PoliceEmergency";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const Ok = ({ v, label }) => (
  <span className="flex items-center gap-1.5 text-sm">{v ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-slate-400" />}{label}</span>
);

function VerifyProviders() {
  const api = useApi();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { setRes((await api.get("/admin/integrations/verify")).data); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  return (
    <div className="pt-2 border-t">
      <p className="text-xs text-slate-500 mb-2">Ticks above only mean a key is configured. Check live availability (read-only, changes nothing):</p>
      <Button variant="outline" className="h-10" onClick={run} disabled={busy} data-testid="verify-providers">{busy ? "Checking…" : "Check provider availability"}</Button>
      {res && <div className="text-sm mt-2 space-y-0.5" data-testid="verify-providers-result">{Object.entries(res).map(([k, v]) => <p key={k}><Ok v={v === "verified"} label={`${k}: ${v}`} /></p>)}</div>}
    </div>
  );
}

function SyncAgent() {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState(null);
  const run = async () => {
    setBusy(true);
    try { const { data } = await api.post("/admin/guardian-ai/sync"); setRep(data); toast[data.agent === "ok" ? "success" : "error"](data.agent === "ok" ? "Guardian AI agent configured" : "Agent update failed — see details"); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="pt-2 border-t">
      <Button variant="outline" className="h-10" onClick={() => { if (window.confirm("This overwrites the ElevenLabs agent's prompt, first message and tool list with the app defaults. Your working configuration (voice, languages, custom prompt) may change. Continue?")) run(); }} disabled={busy} data-testid="guardian-ai-sync">{busy ? "Configuring…" : "Reset Guardian AI agent to app defaults"}</Button>
      {rep && <div className="text-xs mt-2 space-y-0.5" data-testid="guardian-ai-sync-report"><p>Agent: {rep.agent}</p>{Object.entries(rep.tools).map(([k, v]) => <p key={k}>{k}: {v}</p>)}</div>}
    </div>
  );
}

function Integrations() {
  const api = useApi();
  const [d, setD] = useState(null);
  useEffect(() => { api.get("/admin/integrations").then(({ data }) => setD(data)).catch(() => {}); }, [api]);
  if (!d) return null;
  const prov = { resend: "Your Resend account", emergent_managed: "Emergent-managed email", none: "Not configured — guardian emails unavailable" }[d.guardian_email_provider];
  return (
    <Card className="p-4 space-y-2" data-testid="admin-integrations">
      <p className="font-bold text-blue-950 flex items-center gap-2"><Plug className="h-4 w-4" />Integration status (values are never shown)</p>
      <p className="text-sm">Guardian email delivery: <b data-testid="guardian-email-provider">{prov}</b></p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <Ok v={d.resend.api_key} label="RESEND_API_KEY" /><Ok v={d.resend.from_email} label="RESEND_FROM_EMAIL" />
        <Ok v={d.emergent_managed_email} label="Managed email" /><Ok v={d.private_storage} label="Private evidence storage" />
        {Object.entries(d.build2).map(([k, v]) => <Ok key={k} v={v} label={k} />)}
      </div>
      <SyncAgent />
      <VerifyProviders />
    </Card>
  );
}

function EmergencyDialog({ sid, stations, onClose, onChanged }) {
  const api = useApi();
  const [s, setS] = useState(null);
  const [to, setTo] = useState("");
  const load = useCallback(() => api.get(`/admin/emergencies/${sid}`).then(({ data }) => setS(data)).catch((e) => toast.error(errMsg(e))), [api, sid]);
  useEffect(() => { if (sid) { setS(null); setTo(""); load(); } }, [sid, load]);
  const transfer = async () => {
    try { await api.post(`/admin/emergencies/${sid}/transfer`, { station_id: to }); toast.success("Emergency assigned"); load(); onChanged(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open={!!sid} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="admin-emergency-dialog">
        <DialogHeader><DialogTitle>{s ? `${s.citizen_name} · ${s.mode} SOS` : "Loading…"}</DialogTitle>
          <DialogDescription>Citizen contact details are shown only to the assigned station. This view is logged.</DialogDescription></DialogHeader>
        {s && <div className="space-y-4">
          <p className="text-sm">Started {fmtDate(s.started_at)} · {s.status} · {s.response_status} · <b>{s.station_name || `Review queue (${s.routing_reason})`}</b></p>
          <Card className="p-3 bg-slate-50 flex flex-col sm:flex-row gap-2">
            <NativeSelect value={to} onChange={(e) => setTo(e.target.value)} data-testid="emergency-transfer-select">
              <option value="">Assign / transfer to active station</option>
              {stations.filter((x) => x.status === "active" && x.id !== s.station_id).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.district})</option>)}
            </NativeSelect>
            <Button className="h-11 bg-blue-600 hover:bg-blue-700 shrink-0" disabled={!to} onClick={transfer} data-testid="emergency-transfer-submit"><ArrowRightLeft className="h-4 w-4 mr-2" />Assign</Button>
          </Card>
          <EmergencyMapBlock s={s} />
          <p className="text-sm">Guardian alerts: {s.alerts.length ? s.alerts.map((a) => a.status + (a.error ? ` (${a.error})` : "")).join(", ") : "none"}</p>
          <EventList events={s.events} />
        </div>}
      </DialogContent>
    </Dialog>
  );
}

export default function EmergenciesTab() {
  const api = useApi();
  const [ov, setOv] = useState(null);
  const [rows, setRows] = useState(null);
  const [stations, setStations] = useState([]);
  const [filter, setFilter] = useState("queue");
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    try {
      const [o, r, s] = await Promise.all([api.get("/admin/emergency-overview"),
        api.get("/admin/emergencies", { params: { queue: filter === "queue", active: filter === "active" } }), api.get("/admin/stations")]);
      setOv(o.data); setRows(r.data); setStations(s.data);
    } catch (e) { toast.error(errMsg(e)); }
  }, [api, filter]);
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === "visible" && load(), 8000); return () => clearInterval(t); }, [load]);
  return (
    <div className="space-y-4" data-testid="admin-emergencies">
      {ov && <Card className="p-4 space-y-2">
        <p className="text-sm">Active: <b data-testid="admin-em-active">{ov.active}</b> · In review queue (active): <b>{ov.queue_active}</b> · Total sessions: <b>{ov.total}</b> · Evidence items: <b>{ov.evidence_items}</b></p>
        <p className="text-sm">Guardian alerts: {Object.entries(ov.guardian_alerts).map(([k, v]) => `${k} ${v}`).join(" · ") || "none yet"}</p>
        <div className="flex flex-wrap gap-2">{ov.per_station.map((p) => <Pill key={p.station} className="bg-slate-100 text-slate-700">{p.station}: {p.active} active / {p.total}</Pill>)}</div>
      </Card>}
      <Integrations />
      <NativeSelect className="sm:max-w-xs" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="admin-em-filter">
        <option value="queue">Emergency review queue (unassigned)</option><option value="active">All active emergencies</option><option value="all">All sessions</option>
      </NativeSelect>
      <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Started", "Citizen", "Mode", "Station", "Response", "Location"].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{rows?.map((s) => (
          <tr key={s.id} tabIndex={0} role="button" className="border-t hover:bg-blue-50/40 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600" onClick={() => setOpen(s.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(s.id); } }} data-testid="admin-emergency-row">
            <td className="px-4 py-3 whitespace-nowrap">{fmtDate(s.started_at)}</td><td className="px-4 py-3">{s.citizen_name}</td><td className="px-4 py-3 capitalize">{s.mode}</td>
            <td className="px-4 py-3 whitespace-nowrap">{s.station_name || <span className="text-amber-700 font-semibold">Queue · {s.routing_reason}</span>}</td>
            <td className="px-4 py-3 whitespace-nowrap">{s.response_status}</td><td className="px-4 py-3"><ConnBadge s={s} /></td>
          </tr>))}</tbody></table></div>
        {rows?.length === 0 && <Empty title="No emergencies here" />}
      </Card>
      <EmergencyDialog sid={open} stations={stations} onClose={() => setOpen(null)} onChanged={load} />
    </div>
  );
}
