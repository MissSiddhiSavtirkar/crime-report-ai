import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Siren, Settings2, MapPin, Mic, Users, Building2, Timer, CloudUpload, WifiOff, Loader2, FilePlus2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, HelplineCards, Pill } from "@/components/common";
import { MapView, isStale } from "@/components/MapView";
import { useSos } from "@/components/sos/SosProvider";
import { errMsg, fmtDate, useApi } from "@/lib/api";

const ALERT_LABEL = { queued: "Queued", accepted: "Accepted by email provider (delivery not confirmed)", failed: "Failed", unavailable: "Unavailable" };
const GEO_LABEL = { idle: "Off", waiting: "Waiting for GPS…", watching: "Sharing live", denied: "Permission denied", unavailable: "Unavailable", unsupported: "Not supported" };
const REC_LABEL = { off: "Off (not enabled)", recording: "Recording", stopped: "Stopped", denied: "Microphone unavailable", unsupported: "Not supported", interrupted: "Interrupted by the system" };

function HoldButton({ onFire, busy }) {
  const [p, setP] = useState(0);
  const t = useRef(null);
  const begin = () => { if (busy) return; const s = Date.now(); t.current = setInterval(() => { const v = Math.min(1, (Date.now() - s) / 2000); setP(v); if (v >= 1) { clearInterval(t.current); setP(0); onFire(); } }, 50); };
  const cancel = () => { clearInterval(t.current); setP(0); };
  return (
    <button onPointerDown={begin} onPointerUp={cancel} onPointerLeave={cancel} onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) begin(); }} onKeyUp={cancel}
      data-testid="sos-hold-button" aria-label="Press and hold for 2 seconds to send SOS"
      className="relative h-48 w-48 rounded-full bg-red-600 text-white flex flex-col items-center justify-center select-none touch-none shadow-[0_0_0_12px_rgba(220,38,38,0.1)] active:scale-95 transition-transform">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" fill="none" stroke="white" strokeWidth="4" strokeDasharray={`${p * 295} 295`} /></svg>
      {busy ? <Loader2 className="h-10 w-10 animate-spin" /> : <Siren className="h-12 w-12" />}
      <span className="text-3xl font-extrabold mt-1">SOS</span>
      <span className="text-xs font-semibold opacity-90">Press & hold 2s</span>
    </button>
  );
}

const Row = ({ icon: Icon, label, value, testid }) => (
  <div className="flex items-start gap-3 py-3 border-b last:border-0" data-testid={testid}>
    <Icon className="h-5 w-5 text-slate-500 mt-0.5 shrink-0" />
    <div className="min-w-0"><p className="text-sm text-slate-500">{label}</p><div className="font-semibold text-blue-950 break-words">{value}</div></div>
  </div>
);

function useDuration(iso) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

function EndDialog({ open, onClose, needPin, onEnd }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await onEnd(pin); onClose(); } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); setPin(""); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="sos-end-dialog">
        <DialogHeader><DialogTitle>Stop emergency SOS?</DialogTitle>
          <DialogDescription>This stops location sharing and recording, and revokes guardian tracking links.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {needPin && <Input type="password" inputMode="numeric" autoComplete="off" placeholder="Enter your SOS PIN" className="h-12 text-lg" value={pin} onChange={(e) => setPin(e.target.value)} data-testid="sos-end-pin" />}
          {!needPin && <p className="text-sm text-slate-500">Tip: set an SOS PIN in SOS settings so only you can stop an emergency.</p>}
          <Button type="submit" variant="destructive" disabled={busy || (needPin && pin.length < 4)} className="w-full h-12" data-testid="sos-end-confirm">{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Stop SOS</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ActivePanel({ sos }) {
  const { session: s, alerts, geo, rec, online, stopRecording, end, prefs } = sos;
  const [endOpen, setEndOpen] = useState(false);
  const dur = useDuration(s.started_at);
  const loc = s.last_location;
  const silent = s.mode === "silent";
  const [details, setDetails] = useState(!silent);
  if (silent && !details) {
    return (
      <Card className="p-4 space-y-3" data-testid="sos-silent-panel">
        <p className="font-semibold text-blue-950">Protected mode on · {dur}</p>
        <p className="text-sm text-slate-600">Location: {s.share_location ? GEO_LABEL[geo] : "off"} · Recording: {rec.state === "recording" ? "on" : "off"} · Station: {s.response_status}</p>
        {!online && <p className="text-sm text-red-700">Offline — updates not sent.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11" onClick={() => setDetails(true)} data-testid="sos-silent-details">Details</Button>
          {rec.state === "recording" && <Button variant="outline" className="h-11" onClick={() => stopRecording("consent_withdrawn")}>Stop recording</Button>}
          <Button variant="outline" className="h-11" onClick={() => setEndOpen(true)} data-testid="sos-stop-button">Stop</Button>
        </div>
        <p className="text-xs text-slate-500">You can keep using the app normally; protection continues while it stays open.</p>
        <EndDialog open={endOpen} onClose={() => setEndOpen(false)} needPin={!!prefs.has_sos_pin} onEnd={async (pin) => { await end(pin); }} />
      </Card>
    );
  }
  return (
    <div className="space-y-4" data-testid="sos-active-panel">
      <Card className={`p-5 ${silent ? "" : "border-red-300 bg-red-50"}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className={`text-xl font-bold ${silent ? "text-blue-950" : "text-red-700"}`} data-testid="sos-active-status">{silent ? "Silent SOS active" : "SOS ACTIVE"}</p>
            <p className="text-sm text-slate-600">Started {fmtDate(s.started_at)} via {s.method}</p>
          </div>
          <Button variant="destructive" className="h-12 px-6" onClick={() => setEndOpen(true)} data-testid="sos-stop-button"><Square className="h-4 w-4 mr-2" />Stop SOS</Button>
        </div>
        {!online && <p className="mt-3 text-sm font-semibold text-red-700 flex items-center gap-2" data-testid="sos-offline"><WifiOff className="h-4 w-4" />You are offline. New updates are not being transmitted. Call 112.</p>}
      </Card>
      <Card className="p-5">
        <Row icon={Timer} label="Emergency duration" value={dur} testid="sos-duration" />
        <Row icon={MapPin} label="Location sharing" testid="sos-location" value={<>{s.share_location ? GEO_LABEL[geo] : "Turned off in your preferences"}{loc && <span className="block text-xs font-normal text-slate-500">{isStale(loc.server_ts) ? "Last known" : "Latest"}: {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)} (±{Math.round(loc.accuracy || 0)} m) · {fmtDate(loc.server_ts)}</span>}</>} />
        <Row icon={Building2} label="Demo police acknowledgment" testid="sos-police" value={<>{s.response_status}<span className="block text-xs font-normal text-slate-500">{s.station_id ? "Assigned to a demo station" : "In administrator review queue"} · recorded demo actions, not real dispatch</span></>} />
        <Row icon={Users} label="Guardian notifications" testid="sos-guardians" value={alerts.length ? <ul className="space-y-1">{alerts.map((a) => <li key={a.id} className="text-sm">{a.contact_name}: <span className="font-normal">{ALERT_LABEL[a.status]}{a.error ? ` — ${a.error}` : ""}</span></li>)}</ul> : "Processing / none configured"} />
        <Row icon={Mic} label="Emergency audio recording" testid="sos-recording" value={<div className="flex flex-wrap items-center gap-2">{s.audio_opt_in && prefs.audio_opt_in ? REC_LABEL[rec.state] : REC_LABEL.off}{rec.state === "recording" && <><Pill className="bg-red-100 text-red-700">● REC</Pill><Button variant="outline" className="h-9" onClick={() => stopRecording("consent_withdrawn")} data-testid="sos-stop-recording">Stop recording</Button></>}</div>} />
        <Row icon={CloudUpload} label="Evidence backup" testid="sos-backup" value={`${rec.uploaded} audio segment(s) stored on the server${rec.pending ? `, ${rec.pending} waiting to upload` : ""}`} />
      </Card>
      {!silent && loc && <MapView points={[loc]} height={240} />}
      <HelplineCards dense />
      <Card className="p-5"><p className="font-semibold text-blue-950 mb-3">Emergency timeline</p>
        <ul className="space-y-2 text-sm" data-testid="sos-timeline">{[...(s.events || [])].reverse().map((e) => <li key={e.id}><span className="text-slate-500">{fmtDate(e.at)}</span> — {e.text}</li>)}</ul></Card>
      <p className="text-xs text-slate-500">Keep this app open. Browsers cannot reliably share location or record after the app is closed, the screen locks or the phone switches off.</p>
      <EndDialog open={endOpen} onClose={() => setEndOpen(false)} needPin={!!prefs.has_sos_pin} onEnd={async (pin) => { await end(pin); toast.success("SOS ended"); }} />
    </div>
  );
}

export default function SosPage() {
  const sos = useSos();
  const [busy, setBusy] = useState(false);
  const [lastEnded, setLastEnded] = useState(null);
  const [safe, setSafe] = useState(false);
  const api = useApi();
  const confirmSafe = async () => { try { await api.post(`/sos/${lastEnded.id}/safe`); setSafe(true); toast.success("Thanks — marked as safe"); } catch (e) { toast.error(errMsg(e)); } };
  const fire = async () => { setBusy(true); const r = await sos.start("button"); setBusy(false); if (r) { setLastEnded(null); setSafe(false); } };
  if (sos.session) return <div className="max-w-3xl"><ActivePanel sos={{ ...sos, end: async (pin) => setLastEnded(await sos.end(pin)) }} /></div>;
  return (
    <div className="max-w-3xl space-y-5" data-testid="sos-page">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl sm:text-3xl font-bold text-blue-950">Emergency SOS</h1>
        <Button asChild variant="outline" className="h-11"><Link to="/citizen/sos/settings" data-testid="sos-settings-link"><Settings2 className="h-4 w-4 mr-2" />Settings</Link></Button></div>
      {lastEnded && <Card className="p-5 bg-amber-50 border-amber-200" data-testid="sos-ended-card">
        <p className="font-bold text-blue-950">Emergency ended at {fmtDate(lastEnded.ended_at)}</p>
        <p className="text-sm text-slate-600 mb-3">{safe ? "You confirmed you are safe. Your station and guardians were updated." : "Safety not yet confirmed. Tap below when you are safe so your station and guardians know."} Your timeline, location history and recordings are kept in the Evidence Vault.</p>
        <div className="flex flex-wrap gap-2">{!safe && <Button className="h-11 bg-emerald-600 hover:bg-emerald-700" onClick={confirmSafe} data-testid="sos-confirm-safe">I'm safe</Button>}<Button asChild className="h-11 bg-blue-600 hover:bg-blue-700"><Link to={`/citizen/report/new?sos=${lastEnded.id}`} data-testid="sos-prepare-report"><FilePlus2 className="h-4 w-4 mr-2" />Prepare a crime report</Link></Button>
          <Button asChild variant="outline" className="h-11"><Link to="/citizen/evidence" data-testid="sos-open-vault">Open Evidence Vault</Link></Button></div></Card>}
      <Card className="p-6 flex flex-col items-center text-center gap-4">
        <HoldButton onFire={fire} busy={busy} />
        <p className="text-sm text-slate-600 max-w-md">Mode: <b className="capitalize">{sos.prefs.sos_mode || "normal"}</b>. Alerts your demo station or the admin review queue and your trusted guardians. This is a prototype — it does not contact real police. <b>In danger? Call 112.</b></p>
        {!sos.online && <p className="text-sm font-semibold text-red-700 flex items-center gap-2"><WifiOff className="h-4 w-4" />Offline: an SOS cannot be transmitted right now.</p>}
      </Card>
      <HelplineCards />
    </div>
  );
}
