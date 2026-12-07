import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, LocateFixed, Save, Eye, Send, CheckCircle2, Pencil, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, Field, NativeSelect, PageTitle } from "@/components/common";
import { CATEGORIES, DISTRICT_HINT } from "@/lib/constants";
import { useApi, errMsg } from "@/lib/api";
import { reverseDistrict } from "@/lib/geo";
import { scanToReport } from "@/lib/scanReport";
import { EvidenceItem } from "@/components/EvidenceItem";
import { hasLetters } from "@/components/MobileInput";

const EMPTY = { category: "", title: "", description: "", incident_date: "", incident_time: "", address: "", district: "", latitude: null, longitude: null, additional_details: "", evidence_ids: [], sos_id: null };
const IDEM_STORE = "cr-report-idem";

function EvidencePicker({ items, f, setF }) {
  const toggle = (id) => setF((s) => ({ ...s, evidence_ids: s.evidence_ids.includes(id) ? s.evidence_ids.filter((x) => x !== id) : [...s.evidence_ids, id].slice(0, 20) }));
  return (
    <Card className="p-5 mt-4" data-testid="report-evidence-picker">
      <p className="font-semibold text-blue-950">Attach evidence (optional)</p>
      <p className="text-sm text-slate-500 mb-3">Choose items from your Evidence Vault. <Link to="/citizen/evidence" className="text-blue-600 font-semibold">Upload new files</Link> there first.</p>
      {items.length === 0 ? <p className="text-sm text-slate-500">No unattached evidence available.</p> : (
        <div className="space-y-2 max-h-96 overflow-y-auto">{items.map((e) => (
          <EvidenceItem key={e.id} e={e} actions={<label className="flex items-center gap-2 h-9 px-3 rounded-md border text-sm font-medium cursor-pointer"><input type="checkbox" className="h-5 w-5" checked={f.evidence_ids.includes(e.id)} onChange={() => toggle(e.id)} data-testid="report-evidence-checkbox" />Attach</label>} />))}</div>)}
    </Card>
  );
}
const today = () => new Date().toISOString().slice(0, 10);

function validate(f) {
  const e = {};
  const online = f.category === "Cyber fraud";
  if (!f.category) e.category = "Choose a category";
  if (f.title.trim().length < 3 || !hasLetters(f.title)) e.title = "Give a short title (at least 3 characters, with words)";
  if (f.description.trim().length < 10 || !hasLetters(f.description, 5)) e.description = "Describe what happened (at least 10 characters)";
  if (!online && f.address.trim().length < 3) e.address = "Enter the place or a nearby landmark";
  if (!online && f.district.trim().length < 2) e.district = "Enter the district";
  if (f.incident_date && f.incident_date > today()) e.incident_date = "Date cannot be in the future";
  return e;
}

const payload = (f) => {
  const p = { ...f };
  ["category", "incident_date", "incident_time", "additional_details"].forEach((k) => { if (!p[k]) p[k] = null; });
  ["title", "description", "address", "district"].forEach((k) => { p[k] = (p[k] || "").trim(); });
  return p;
};

function FormFields({ f, set, errors, locate, locating }) {
  return (
    <Card className="p-5 sm:p-6 space-y-5" data-testid="report-form">
      <Field label="What happened? (category) *" htmlFor="category" error={errors.category}>
        <NativeSelect id="category" value={f.category} onChange={set("category")} data-testid="report-category">
          <option value="">Choose a category</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Short title *" htmlFor="title" error={errors.title}><Input id="title" maxLength={120} className="h-11 text-base" value={f.title} onChange={set("title")} placeholder="e.g. Mobile phone stolen at bus stop" data-testid="report-title" /></Field>
      <Field label="Description *" htmlFor="description" error={errors.description} hint="Write what you remember. It's okay if you don't know every detail.">
        <Textarea id="description" rows={5} maxLength={5000} className="text-base" value={f.description} onChange={set("description")} data-testid="report-description" />
      </Field>
      <div className="grid sm:grid-cols-2 gap-5">
        <Field label="Date (if known)" htmlFor="incident_date" error={errors.incident_date}><Input id="incident_date" type="date" max={today()} className="h-11" value={f.incident_date || ""} onChange={set("incident_date")} data-testid="report-date" /></Field>
        <Field label="Time (if known)" htmlFor="incident_time"><Input id="incident_time" type="time" className="h-11" value={f.incident_time || ""} onChange={set("incident_time")} data-testid="report-time" /></Field>
      </div>
      <Field label={f.category === "Cyber fraud" ? "Place / address (optional for online fraud)" : "Place / address *"} htmlFor="address" error={errors.address}><Input id="address" maxLength={300} className="h-11 text-base" value={f.address} onChange={set("address")} placeholder="Street, area or nearby landmark" data-testid="report-address" /></Field>
      <Field label={f.category === "Cyber fraud" ? "District (optional — if empty, an admin assigns a station)" : "District *"} htmlFor="district" error={errors.district} hint={DISTRICT_HINT}><Input id="district" maxLength={80} className="h-11 text-base" value={f.district} onChange={set("district")} data-testid="report-district" /></Field>
      <div className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-sm"><p className="font-semibold text-blue-950">GPS location (optional)</p>
          <p className="text-slate-500" data-testid="report-gps-value">{f.latitude != null ? `${f.latitude.toFixed(5)}, ${f.longitude.toFixed(5)}` : "Not added. Use this only if you are at the incident location."}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={locate} disabled={locating} data-testid="report-use-location">{locating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <LocateFixed className="h-4 w-4 mr-2" />}Use my location</Button>
          {f.latitude != null && <Button type="button" variant="ghost" className="h-11" onClick={() => set("coords")(null)} data-testid="report-clear-location">Clear</Button>}
          {f.latitude != null && <Button type="button" variant="outline" className="h-11" data-testid="report-detect-district" onClick={async () => {
            try { const d = await reverseDistrict(f.latitude, f.longitude); if (!d) return toast.error("Could not detect a district"); if (window.confirm(`Detected district: ${d}. Use it as the INCIDENT district? Choose Cancel if the incident happened elsewhere.`)) set("district")({ target: { value: d } }); }
            catch (e) { toast.error(e.message); }
          }}>Detect district</Button>}
        </div>
      </div>
      <Field label="Additional details (optional)" htmlFor="additional_details" hint="Suspect description, vehicle number, witnesses, items lost…">
        <Textarea id="additional_details" rows={3} maxLength={2000} value={f.additional_details || ""} onChange={set("additional_details")} data-testid="report-additional" />
      </Field>
    </Card>
  );
}

const Row = ({ k, v }) => (<div className="py-2.5 border-b last:border-0 grid sm:grid-cols-[180px_1fr] gap-1"><span className="text-sm text-slate-500">{k}</span><span className="text-blue-950 break-words whitespace-pre-wrap">{v || "—"}</span></div>);

function Review({ f }) {
  return (
    <Card className="p-5 sm:p-6" data-testid="report-review">
      <p className="font-bold text-blue-950 mb-2">Please check your report</p>
      <Row k="Category" v={f.category} /><Row k="Title" v={f.title} /><Row k="Description" v={f.description} />
      <Row k="Date / time" v={[f.incident_date, f.incident_time].filter(Boolean).join(" ")} /><Row k="Address" v={f.address} /><Row k="District" v={f.district} />
      <Row k="GPS" v={f.latitude != null ? `${f.latitude.toFixed(5)}, ${f.longitude.toFixed(5)}` : ""} /><Row k="Additional details" v={f.additional_details} /><Row k="Evidence" v={f.evidence_ids.length ? `${f.evidence_ids.length} item(s) attached` : ""} />
      <div className="flex gap-3 p-3 mt-4 rounded-xl bg-amber-50 text-sm text-amber-900"><Info className="h-5 w-5 shrink-0" />This is a prototype. Submitting does not register an official FIR or dispatch police. For emergencies call 112.</div>
    </Card>
  );
}

function Done({ r }) {
  return (
    <Card className="p-6 sm:p-8 text-center max-w-xl" data-testid="report-success">
      <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto mb-3" />
      <h2 className="text-2xl font-bold text-blue-950">Complaint submitted</h2>
      <p className="text-slate-500 mt-1">Your reference number</p>
      <p className="text-3xl font-extrabold text-blue-600 tracking-wide mt-1" data-testid="report-reference">{r.reference}</p>
      <p className="text-sm text-slate-600 mt-4" data-testid="report-routing">{r.duplicate && "This complaint was already received earlier, so no duplicate was created. "}{r.station_name ? `Routed to ${r.station_name} (demo station).` : "Placed in the administrator review queue for station assignment."}</p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
        <Button asChild className="h-11 bg-blue-600 hover:bg-blue-700"><Link to={`/citizen/reports/${r.id}`} data-testid="report-view-details">Track this complaint</Link></Button>
        <Button asChild variant="outline" className="h-11"><Link to="/citizen" data-testid="report-done-home">Back to home</Link></Button>
      </div>
    </Card>
  );
}

export default function ReportForm() {
  const api = useApi();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [draftId, setDraftId] = useState(params.get("draft"));
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [mode, setMode] = useState("edit");
  const [busy, setBusy] = useState("");
  const [locating, setLocating] = useState(false);
  const [done, setDone] = useState(null);
  const [myEvidence, setMyEvidence] = useState([]);

  useEffect(() => {
    api.get("/evidence").then(({ data }) => setMyEvidence(data.filter((x) => !x.report_id && x.upload_status === "stored"))).catch(() => {});
    const scanId = params.get("scan");
    if (scanId && !draftId) {
      api.get(`/cyber/history/${scanId}`).then(({ data: s }) => {
        const pre = scanToReport(s);
        const ev = params.get("evidence");
        setF((cur) => ({ ...cur, category: pre.category, title: cur.title || pre.title, description: cur.description || pre.description,
          additional_details: cur.additional_details || pre.additional_details, evidence_ids: ev && !cur.evidence_ids.includes(ev) ? [...cur.evidence_ids, ev] : cur.evidence_ids }));
        toast.success("Pre-filled from your Cyber Shield scan. Edit the description, add date and place, then review.");
      }).catch((e) => toast.error(errMsg(e)));
    }
    const sosId = params.get("sos");
    if (!sosId || draftId) return;
    api.get(`/sos/${sosId}`).then(({ data: s }) => {
      const t = new Date(s.started_at);
      const pad = (n) => String(n).padStart(2, "0");
      const loc = s.last_location;
      setF((cur) => ({ ...cur, sos_id: s.id, district: s.district || cur.district,
        incident_date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, incident_time: `${pad(t.getHours())}:${pad(t.getMinutes())}`,
        latitude: loc?.latitude ?? null, longitude: loc?.longitude ?? null,
        description: cur.description || `Emergency SOS activated at ${t.toLocaleString()}${s.ended_at ? `, ended at ${new Date(s.ended_at).toLocaleString()}` : ""}. What happened: `,
        additional_details: cur.additional_details || `Linked emergency session with ${s.location_count} location points and ${s.evidence.length} evidence item(s).` }));
      toast.success("Pre-filled from your emergency session. Choose any recordings to attach below, then review.");
    }).catch((e) => toast.error(errMsg(e)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!draftId) return;
    api.get(`/drafts/${draftId}`).then(({ data }) => setF({ ...EMPTY, ...Object.fromEntries(Object.entries(data.data).map(([k, v]) => [k, v ?? EMPTY[k]])) }))
      .catch((e) => { toast.error(errMsg(e)); setDraftId(null); nav("/citizen/report/new", { replace: true }); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => {
    if (k === "coords") return setF((s) => ({ ...s, latitude: null, longitude: null }));
    setF((s) => ({ ...s, [k]: e.target.value }));
  };

  const locate = () => {
    if (!navigator.geolocation) return toast.error("Location is not supported on this device. Enter the address manually.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setF((s) => ({ ...s, latitude: p.coords.latitude, longitude: p.coords.longitude })); setLocating(false); toast.success("Location added"); },
      () => { setLocating(false); toast.error("Could not get your location. You can type the address instead."); },
      { enableHighAccuracy: true, timeout: 10000 });
  };

  const saveDraft = async () => {
    setBusy("draft");
    try {
      const body = payload(f);
      if (draftId) await api.put(`/drafts/${draftId}`, body);
      else { const { data } = await api.post("/drafts", body); setDraftId(data.id); }
      toast.success("Draft saved privately. It will be deleted after 24 hours.");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };

  const review = () => {
    const e = validate(f);
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Please fix the highlighted fields"); return; }
    setMode("review");
    window.scrollTo(0, 0);
  };

  const submit = async () => {
    if (busy) return;
    setBusy("submit");
    const fp = [f.category, f.title.trim(), f.description.trim(), f.district.trim()].join("|");
    const saved = JSON.parse(localStorage.getItem(IDEM_STORE) || "null");
    const key = saved && saved.fp === fp ? saved.key : crypto.randomUUID();
    localStorage.setItem(IDEM_STORE, JSON.stringify({ key, fp }));
    try {
      const { data } = await api.post("/reports", { ...payload(f), idempotency_key: key, draft_id: draftId || undefined });
      localStorage.removeItem(IDEM_STORE);
      setDone(data);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };

  if (done) return <Done r={done} />;
  return (
    <div className="max-w-3xl">
      <PageTitle title={mode === "edit" ? "Report a crime" : "Review your report"} subtitle={draftId ? "Editing a saved draft" : "Fields marked * are required. Your identity stays confidential."} />
      {mode === "edit" ? <><FormFields f={f} set={set} errors={errors} locate={locate} locating={locating} /><EvidencePicker items={myEvidence} f={f} setF={setF} /></> : <Review f={f} />}
      <div className="flex flex-col sm:flex-row gap-3 mt-5">
        {mode === "edit" ? (
          <>
            <Button className="h-12 px-6 text-base bg-blue-600 hover:bg-blue-700" onClick={review} data-testid="report-review-button"><Eye className="h-4 w-4 mr-2" />Review report</Button>
            <Button variant="outline" className="h-12" onClick={saveDraft} disabled={!!busy} data-testid="report-save-draft">{busy === "draft" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Save as draft</Button>
          </>
        ) : (
          <>
            <Button className="h-12 px-6 text-base bg-blue-600 hover:bg-blue-700" onClick={submit} disabled={!!busy} data-testid="report-submit-button">{busy === "submit" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}Submit complaint</Button>
            <Button variant="outline" className="h-12" onClick={() => setMode("edit")} disabled={!!busy} data-testid="report-edit-button"><Pencil className="h-4 w-4 mr-2" />Edit</Button>
          </>
        )}
      </div>
    </div>
  );
}
