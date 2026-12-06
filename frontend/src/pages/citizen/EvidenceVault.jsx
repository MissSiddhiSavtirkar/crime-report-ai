import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Upload, Loader2, Siren, ChevronDown, FilePlus2, Paperclip, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, PageTitle, NativeSelect, Empty, Pill } from "@/components/common";
import { EvidenceItem, EvidenceList } from "@/components/EvidenceItem";
import { MapView } from "@/components/MapView";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const ACCEPT = "image/*,video/mp4,video/webm,video/quicktime,audio/*,application/pdf,text/plain";

function UploadBox({ targets, onDone }) {
  const api = useApi();
  const ref = useRef(null);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) return toast.error("File must be 25 MB or smaller");
    const fd = new FormData();
    fd.append("file", f);
    const [kind, id] = target.split(":");
    if (id) fd.append(kind === "r" ? "report_id" : "draft_id", id);
    setBusy(true);
    try { await api.post("/evidence", fd); toast.success("Evidence stored securely"); onDone(); } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5 space-y-3" data-testid="evidence-upload">
      <p className="font-semibold text-blue-950">Upload evidence</p>
      <p className="text-sm text-slate-500">Photos, videos, audio, PDF or text — up to 25 MB. Stored privately; only you and the station assigned to the linked case can open it.</p>
      <div className="flex flex-col sm:flex-row gap-3">
        <NativeSelect value={target} onChange={(e) => setTarget(e.target.value)} data-testid="evidence-upload-target">
          <option value="">Don't attach yet</option>
          {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </NativeSelect>
        <input ref={ref} type="file" accept={ACCEPT} className="hidden" onChange={pick} data-testid="evidence-file-input" />
        <Button className="h-11 bg-blue-600 hover:bg-blue-700 shrink-0" disabled={busy} onClick={() => ref.current?.click()} data-testid="evidence-choose-file">
          {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}Choose file</Button>
      </div>
    </Card>
  );
}

function AttachMenu({ e, targets, onDone }) {
  const api = useApi();
  if (e.report_id) return <Pill className="bg-blue-50 text-blue-700">Attached to report</Pill>;
  const attach = async (v) => {
    const [kind, id] = v.split(":");
    try { await api.post(`/evidence/${e.id}/attach`, kind === "r" ? { report_id: id } : { draft_id: id }); toast.success("Evidence attached"); onDone(); } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <NativeSelect className="h-9 w-44 text-sm" value="" onChange={(ev) => ev.target.value && attach(ev.target.value)} data-testid="evidence-attach-select">
      <option value="">Attach to…</option>{targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
    </NativeSelect>
  );
}

function SessionCard({ s }) {
  const api = useApi();
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  const toggle = async () => {
    setOpen(!open);
    if (!d) { try { const { data } = await api.get(`/sos/${s.id}`); setD(data); } catch (e) { toast.error(errMsg(e)); } }
  };
  return (
    <Card className="p-4" data-testid="sos-session-card">
      <button className="w-full flex items-center justify-between gap-3 text-left" onClick={toggle} data-testid="sos-session-toggle">
        <div><p className="font-semibold text-blue-950 flex items-center gap-2"><Siren className="h-4 w-4 text-red-600" />{s.mode === "silent" ? "Silent" : "Normal"} SOS · {fmtDate(s.started_at)}</p>
          <p className="text-sm text-slate-500">{s.status === "active" ? "Active" : `Ended ${fmtDate(s.ended_at)}`} · {s.response_status} · {s.location_count} location points · {s.recording?.chunks || 0} audio segments</p></div>
        <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && d && (
        <div className="mt-4 space-y-4">
          {d.locations.length > 0 ? <MapView points={d.locations} height={240} /> : <p className="text-sm text-slate-500">No location history recorded.</p>}
          {d.recording?.status === "interrupted" && <p className="text-sm text-amber-700">Recording was interrupted; the audio may be incomplete.</p>}
          <div><p className="text-sm font-semibold text-blue-950 mb-2">Timeline</p>
            <ul className="text-sm space-y-1">{d.events.map((e) => <li key={e.id}><span className="text-slate-500">{fmtDate(e.at)}</span> — {e.text}</li>)}</ul></div>
          <div><p className="text-sm font-semibold text-blue-950 mb-2">Recordings & files</p><EvidenceList items={d.evidence} empty="No recordings for this session." /></div>
          {s.status !== "active" && <Button asChild variant="outline" className="h-11"><Link to={`/citizen/report/new?sos=${s.id}`} data-testid="session-prepare-report"><FilePlus2 className="h-4 w-4 mr-2" />Prepare a crime report from this emergency</Link></Button>}
        </div>
      )}
    </Card>
  );
}

export default function EvidenceVault() {
  const api = useApi();
  const [items, setItems] = useState(null);
  const [sessions, setSessions] = useState(null);
  const [targets, setTargets] = useState([]);
  const load = useCallback(async () => {
    try {
      const [e, s, r, d] = await Promise.all([api.get("/evidence"), api.get("/sos"), api.get("/reports"), api.get("/drafts")]);
      setItems(e.data); setSessions(s.data);
      setTargets([...r.data.map((x) => ({ value: `r:${x.id}`, label: `${x.reference} · ${x.title.slice(0, 30)}` })),
        ...d.data.map((x) => ({ value: `d:${x.id}`, label: `Draft · ${(x.data.title || "Untitled").slice(0, 30)}` }))]);
    } catch (e) { toast.error(errMsg(e)); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const uploads = items?.filter((e) => e.kind === "upload") || [];
  return (
    <div className="max-w-4xl space-y-4" data-testid="evidence-vault-page">
      <PageTitle title="Evidence Vault" subtitle="Private storage for your emergency recordings and case evidence." />
      <p className="text-xs text-slate-500 flex gap-2"><Info className="h-4 w-4 shrink-0" />SHA-256 hashes and timestamps help show a file hasn't changed since upload. They do not guarantee legal admissibility. Emergency evidence never expires with drafts.</p>
      <Tabs defaultValue="sessions">
        <TabsList className="h-11 mb-3">
          <TabsTrigger value="sessions" className="h-9" data-testid="vault-tab-sessions">Emergency sessions ({sessions?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="files" className="h-9" data-testid="vault-tab-files">Uploaded files ({uploads.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="sessions" className="space-y-3">
          {sessions?.length === 0 && <Card><Empty icon={Siren} title="No emergency sessions">SOS sessions and their recordings appear here.</Empty></Card>}
          {sessions?.map((s) => <SessionCard key={s.id} s={s} />)}
        </TabsContent>
        <TabsContent value="files" className="space-y-3">
          <UploadBox targets={targets} onDone={load} />
          {uploads.length === 0 && <Card><Empty icon={Paperclip} title="No uploaded files yet" /></Card>}
          {uploads.map((e) => <EvidenceItem key={e.id} e={e} actions={<AttachMenu e={e} targets={targets} onDone={load} />} />)}
        </TabsContent>
      </Tabs>
    </div>
  );
}
