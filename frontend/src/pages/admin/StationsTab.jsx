import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, KeyRound, Power, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, Field, Pill, Empty } from "@/components/common";
import { useApi, errMsg } from "@/lib/api";

const BLANK = { station_code: "", name: "", email: "", password: "", phone: "", address: "", district: "", state: "", jurisdiction: "", latitude: "", longitude: "" };
const TEXT_FIELDS = [["name", "Station name"], ["phone", "Contact number"], ["address", "Address"], ["district", "District"], ["state", "State"]];

function toBody(f, create) {
  const b = { name: f.name.trim(), phone: f.phone.trim(), address: f.address.trim(), district: f.district.trim(), state: f.state.trim(),
    jurisdiction: f.jurisdiction.split(",").map((s) => s.trim()).filter(Boolean),
    latitude: f.latitude === "" ? null : Number(f.latitude), longitude: f.longitude === "" ? null : Number(f.longitude) };
  if (create) Object.assign(b, { station_code: f.station_code.trim(), email: f.email.trim(), password: f.password });
  return b;
}

function StationDialog({ open, station, onClose, onSaved }) {
  const api = useApi();
  const create = !station;
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(station ? { ...BLANK, ...station, jurisdiction: (station.jurisdiction || []).join(", "), latitude: station.latitude ?? "", longitude: station.longitude ?? "" } : BLANK);
  }, [open, station]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (create) await api.post("/admin/stations", toBody(f, true));
      else await api.put(`/admin/stations/${station.id}`, toBody(f, false));
      toast.success(create ? "Station account created" : "Station updated");
      onSaved();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="station-dialog">
        <DialogHeader><DialogTitle>{create ? "Create police station account" : `Edit ${station.station_code}`}</DialogTitle>
          <DialogDescription>Use fictional demonstration data only. {create && "The station signs in with this email and password."}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="grid sm:grid-cols-2 gap-4">
          {create && <>
            <Field label="Unique station ID" htmlFor="s_code"><Input id="s_code" required placeholder="DEMO-PS-001" className="h-11" value={f.station_code} onChange={set("station_code")} data-testid="station-code" /></Field>
            <Field label="Official contact email" htmlFor="s_email"><Input id="s_email" type="email" required className="h-11" value={f.email} onChange={set("email")} data-testid="station-email" /></Field>
            <Field label="Initial password (min 8)" htmlFor="s_pw" hint="Share it securely with the station."><Input id="s_pw" type="password" required minLength={8} className="h-11" value={f.password} onChange={set("password")} data-testid="station-password" /></Field>
          </>}
          {TEXT_FIELDS.map(([k, l]) => <Field key={k} label={l} htmlFor={`s_${k}`}><Input id={`s_${k}`} required className="h-11" value={f[k]} onChange={set(k)} data-testid={`station-${k}`} /></Field>)}
          <div className="sm:col-span-2"><Field label="Configured jurisdiction (areas, comma separated)" htmlFor="s_j" hint="Reports whose district matches one of these areas, or the station district, are routed here."><Input id="s_j" className="h-11" value={f.jurisdiction} onChange={set("jurisdiction")} data-testid="station-jurisdiction" /></Field></div>
          <Field label="Latitude (optional)" htmlFor="s_lat"><Input id="s_lat" type="number" step="any" className="h-11" value={f.latitude} onChange={set("latitude")} data-testid="station-latitude" /></Field>
          <Field label="Longitude (optional)" htmlFor="s_lng"><Input id="s_lng" type="number" step="any" className="h-11" value={f.longitude} onChange={set("longitude")} data-testid="station-longitude" /></Field>
          <Button type="submit" disabled={busy} className="sm:col-span-2 h-12 bg-blue-600 hover:bg-blue-700" data-testid="station-save">{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{create ? "Create station account" : "Save changes"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetDialog({ station, onClose }) {
  const api = useApi();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post(`/admin/stations/${station.id}/reset-password`, { password: pw }); toast.success("Credentials reset. Existing sessions were signed out."); setPw(""); onClose(); }
    catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!station} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="reset-dialog">
        <DialogHeader><DialogTitle>Reset credentials</DialogTitle><DialogDescription>{station?.name} — set a new password. All active sessions will be signed out.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password (min 8)" htmlFor="r_pw"><Input id="r_pw" type="password" minLength={8} required className="h-11" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="reset-password-input" /></Field>
          <Button type="submit" disabled={busy} className="w-full h-11 bg-blue-600 hover:bg-blue-700" data-testid="reset-password-submit">{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Reset password</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function StationsTab({ onChanged, onViewReports }) {
  const api = useApi();
  const [rows, setRows] = useState(null);
  const [dlg, setDlg] = useState({ open: false, station: null });
  const [reset, setReset] = useState(null);
  const load = useCallback(() => api.get("/admin/stations").then(({ data }) => setRows(data)).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { load(); }, [load]);
  const toggle = async (s) => {
    try { await api.post(`/admin/stations/${s.id}/status`, { status: s.status === "active" ? "inactive" : "active" }); toast.success("Station status updated"); load(); onChanged(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-3" data-testid="admin-stations">
      <div className="flex justify-end"><Button className="h-11 bg-blue-600 hover:bg-blue-700" onClick={() => setDlg({ open: true, station: null })} data-testid="station-create-button"><Plus className="h-4 w-4 mr-2" />Create station</Button></div>
      {rows?.length === 0 && <Card><Empty title="No police stations yet">Create a fictional demo station to start routing reports.</Empty></Card>}
      {rows?.map((s) => (
        <Card key={s.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3" data-testid="station-row">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><p className="font-bold text-blue-950">{s.name}</p><Pill className="bg-slate-100 text-slate-700">{s.station_code}</Pill>
              <Pill className={s.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"} data-testid="station-status">{s.status}</Pill></div>
            <p className="text-sm text-slate-600 break-words">{s.email} · {s.phone} · {s.district}, {s.state}</p>
            <p className="text-xs text-slate-500 break-words">Jurisdiction: {s.jurisdiction?.length ? s.jurisdiction.join(", ") : "district only"} · {s.report_count} reports</p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button variant="outline" className="h-10" onClick={() => onViewReports(s.id)} data-testid="station-view-reports"><FileText className="h-4 w-4 mr-1" />Reports</Button>
            <Button variant="outline" className="h-10" onClick={() => setDlg({ open: true, station: s })} data-testid="station-edit"><Pencil className="h-4 w-4 mr-1" />Edit</Button>
            <Button variant="outline" className="h-10" onClick={() => setReset(s)} data-testid="station-reset"><KeyRound className="h-4 w-4 mr-1" />Reset</Button>
            <Button variant="outline" className={`h-10 ${s.status === "active" ? "text-red-600" : "text-emerald-700"}`} onClick={() => toggle(s)} data-testid="station-toggle"><Power className="h-4 w-4 mr-1" />{s.status === "active" ? "Deactivate" : "Activate"}</Button>
          </div>
        </Card>
      ))}
      <StationDialog open={dlg.open} station={dlg.station} onClose={() => setDlg({ open: false, station: null })} onSaved={() => { setDlg({ open: false, station: null }); load(); onChanged(); }} />
      <ResetDialog station={reset} onClose={() => setReset(null)} />
    </div>
  );
}
