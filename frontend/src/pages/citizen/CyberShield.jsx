import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import jsQR from "jsqr";
import { Link2, QrCode, MessageSquareWarning, ImageUp, FileSearch, Loader2, Copy, FilePlus2, Trash2, Camera, ShieldCheck, ShieldAlert, ShieldQuestion, ShieldX, CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, PageTitle, Pill, NativeSelect } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const STATUS = {
  safe: { label: "No known threats", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: ShieldCheck, note: "The reputation check found no known threat and our independent checks found no warning signs. This is not a guarantee of safety — stay careful." },
  caution: { label: "Caution", cls: "bg-yellow-50 text-yellow-800 border-yellow-300", icon: ShieldAlert, note: "No known threat was reported, but there are weaker warning signs below. Be careful before entering any details." },
  suspicious: { label: "Suspicious", cls: "bg-orange-50 text-orange-800 border-orange-300", icon: ShieldAlert, note: "Strong warning signs found. Do not open, pay, share OTPs or enter details." },
  dangerous: { label: "Dangerous", cls: "bg-red-50 text-red-700 border-red-200", icon: ShieldX, note: "Known threat or strong scam signs. Do not open, pay or reply." },
  invalid: { label: "Invalid web address", cls: "bg-slate-50 text-slate-700 border-slate-300", icon: ShieldX, note: "This is not a valid or supported web address, so it was not checked. Genuine websites never use such addresses." },
  unknown: { label: "Unknown", cls: "bg-slate-50 text-slate-700 border-slate-200", icon: ShieldQuestion, note: "Not enough information to judge. Unknown does not mean safe." },
  unavailable: { label: "Check unavailable", cls: "bg-slate-50 text-slate-700 border-slate-200", icon: CloudOff, note: "The reputation service could not be reached and no other warning signs were found. This is not a safe verdict — try again later." },
};

function UrlDetails({ a }) {
  if (!a?.valid) return null;
  const Row = ({ k, v }) => (v ? <p><b>{k}:</b> <span className="break-all">{v}</span></p> : null);
  return (
    <div className="text-sm bg-white/70 rounded-lg p-3 space-y-0.5" data-testid="url-details">
      <Row k="Hostname" v={a.hostname} />{a.hostname_ascii !== a.hostname && <Row k="Technical (punycode) form" v={a.hostname_ascii} />}
      <Row k="Registrable domain" v={a.registrable_domain} /><Row k="Protocol" v={a.scheme === "https" ? "HTTPS (encrypted)" : "HTTP (not encrypted)"} />
      <Row k="Possible impersonated brand" v={a.impersonated_brand} />{a.character_substitution && <Row k="Character substitution" v="Digits or symbols replace letters" />}
      {a.official_domain && <p className="text-emerald-700">Registrable domain is on our reference list of official domains.</p>}
      {a.findings?.filter((x) => x.level === "info").map((x) => <p key={x.text} className="text-slate-600">{x.text}</p>)}
    </div>
  );
}

const List = ({ title, items }) => items?.length ? <div><p className="text-sm font-semibold text-blue-950">{title}</p><ul className="list-disc pl-5 text-sm space-y-0.5">{items.map((x, i) => <li key={i} className="break-words">{x}</li>)}</ul></div> : null;

function resultText(s) {
  const r = s.result;
  return [`CrimeReport-AI Cyber Shield (${s.kind}) — ${(STATUS[s.status] || STATUS.unknown).label}`, `Checked: ${s.summary}`, `Time: ${fmtDate(s.created_at)}`,
    r.explanation, ...(r.warnings || r.indicators || []).map((x) => `• ${x}`), r.safe_browsing?.matches?.length ? `Google Safe Browsing: ${r.safe_browsing.matches.join(", ")}` : "",
    r.stats ? `VirusTotal: ${r.stats.malicious || 0} malicious, ${r.stats.suspicious || 0} suspicious, ${r.stats.harmless || 0} harmless, ${r.stats.undetected || 0} undetected` : ""].filter(Boolean).join("\n");
}

export function ScanResult({ s, extraAction }) {
  const st = STATUS[s.status] || STATUS.unknown;
  const r = s.result;
  const Icon = st.icon;
  return (
    <Card className={`p-5 border ${st.cls} space-y-3`} data-testid="scan-result">
      <div className="flex items-center gap-2"><Icon className="h-6 w-6" /><p className="text-lg font-bold" data-testid="scan-status">{st.label}</p></div>
      <p className="text-sm">{st.note}</p>
      <p className="text-sm text-slate-600 break-all">Checked: <span className="font-mono">{s.summary}</span> · {fmtDate(s.created_at)}</p>
      {r.type === "upi" && <div className="text-sm space-y-0.5 bg-white/70 rounded-lg p-3"><p className="font-semibold text-blue-950">Decoded UPI payment details</p><p><b>Payee:</b> {r.payee_name || "—"} ({r.payee_vpa || "no ID"})</p><p><b>Amount:</b> {r.amount ? `₹${r.amount}` : "not pre-filled"}</p>{r.note && <p><b>Note:</b> {r.note}</p>}{r.info?.map((x) => <p key={x} className="text-slate-600">{x}</p>)}<p className="text-xs text-slate-500">{r.note_on_verification}</p></div>}
      <UrlDetails a={r.analysis || r.url_check?.analysis} />
      {r.safe_browsing && <p className="text-sm"><b>Google Safe Browsing:</b> {r.safe_browsing.available ? (r.safe_browsing.matches.length ? r.safe_browsing.matches.join(", ") : "no known threat match") : r.safe_browsing.error}</p>}
      {r.url_check?.safe_browsing && <p className="text-sm"><b>Link check:</b> {r.url_check.safe_browsing.available ? (r.url_check.safe_browsing.matches.length ? r.url_check.safe_browsing.matches.join(", ") : "no known threat match") : r.url_check.safe_browsing.error}</p>}
      {r.stats && <p className="text-sm"><b>VirusTotal engines:</b> {r.stats.malicious || 0} malicious · {r.stats.suspicious || 0} suspicious · {r.stats.harmless || 0} harmless · {r.stats.undetected || 0} undetected{r.type ? ` · ${r.type}` : ""}</p>}
      {r.found === false && <p className="text-sm">VirusTotal has never seen this file. That does not make it safe — don't install files from people you don't trust.</p>}
      {r.error && <p className="text-sm">{r.error}</p>}
      {r.explanation && <p className="text-sm">{r.explanation}</p>}
      <List title={["suspicious", "dangerous", "caution", "invalid"].includes(s.status) ? "Warning signs" : "Scan findings"} items={r.warnings?.length ? r.warnings : r.indicators} />
      {r.scam_types?.length > 0 && <div className="flex flex-wrap gap-1">{r.scam_types.map((t) => <Pill key={t} className="bg-white border">{t}</Pill>)}</div>}
      <List title="What to do" items={r.recommended_actions} />
      {r.links?.length > 0 && <List title="Links found" items={r.links.map((l) => `${l.url} — ${(STATUS[l.status] || STATUS.unknown).label}${l.check?.warnings?.length ? `: ${l.check.warnings.join("; ")}` : ""}`)} />}
      {r.extracted_text && <details className="text-sm"><summary className="cursor-pointer font-semibold">Text read from screenshot</summary><p className="whitespace-pre-wrap mt-1">{r.extracted_text}</p></details>}
      <p className="text-xs text-slate-500">Never open suspicious links or pay through unknown QR codes. Lost money? Call 1930 or visit cybercrime.gov.in.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-10" onClick={() => navigator.clipboard.writeText(resultText(s)).then(() => toast.success("Result copied"))} data-testid="scan-copy"><Copy className="h-4 w-4 mr-1" />Copy result</Button>
        <Button asChild variant="outline" className="h-10"><Link to={`/citizen/report/new?scan=${s.id}`} data-testid="scan-report"><FilePlus2 className="h-4 w-4 mr-1" />Report this as a crime</Link></Button>
        {extraAction}
      </div>
    </Card>
  );
}

function useScan(onDone) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const run = async (path, body) => {
    setBusy(true); setRes(null);
    try { const { data } = await api.post(path, body); setRes(data); onDone(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return { busy, res, run };
}

const Go = ({ busy, disabled, children, ...p }) => (
  <Button className="h-12 bg-emerald-600 hover:bg-emerald-700" disabled={busy || disabled} {...p}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{children}</Button>
);

function UrlTab({ initial, onDone }) {
  const [url, setUrl] = useState(initial || "");
  const { busy, res, run } = useScan(onDone);
  return (<div className="space-y-3">
    <Input className="h-12" placeholder="Paste a suspicious link (it will not be opened)" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="url-input" />
    <Go busy={busy} disabled={url.trim().length < 4} onClick={() => run("/cyber/url", { url })} data-testid="url-scan">Check link</Go>
    {res && <ScanResult s={res} />}
  </div>);
}

function QrTab({ onDone }) {
  const [content, setContent] = useState("");
  const [cam, setCam] = useState(false);
  const video = useRef(null);
  const { busy, res, run } = useScan(onDone);
  const decode = (img, w, h) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0, w, h);
    return jsQR(ctx.getImageData(0, 0, w, h).data, w, h)?.data;
  };
  const fromFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const img = new Image();
    img.onload = () => { const s = Math.min(1, 1200 / Math.max(img.width, img.height)); const d = decode(img, Math.round(img.width * s), Math.round(img.height * s)); URL.revokeObjectURL(img.src); d ? setContent(d) : toast.error("No QR code found in this image"); };
    img.src = URL.createObjectURL(f);
  };
  useEffect(() => {
    if (!cam) return undefined;
    let stream, raf, alive = true;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" } }).then((s) => {
      stream = s; video.current.srcObject = s; video.current.play();
      const tick = () => {
        if (!alive) return;
        const v = video.current;
        if (v?.videoWidth) { const d = decode(v, v.videoWidth, v.videoHeight); if (d) { setContent(d); setCam(false); return; } }
        raf = requestAnimationFrame(tick);
      };
      tick();
    }).catch(() => { toast.error("Camera unavailable or permission denied. Upload a QR image instead."); setCam(false); });
    return () => { alive = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [cam]);
  return (<div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="h-12" onClick={() => setCam(!cam)} data-testid="qr-camera"><Camera className="h-4 w-4 mr-2" />{cam ? "Stop camera" : "Scan with camera"}</Button>
      <label className="inline-flex items-center h-12 px-4 rounded-md border bg-white cursor-pointer text-sm font-medium"><ImageUp className="h-4 w-4 mr-2" />Upload QR image<input type="file" accept="image/*" className="hidden" onChange={fromFile} data-testid="qr-upload" /></label>
    </div>
    {cam && <video ref={video} className="w-full max-w-sm rounded-xl border" muted playsInline />}
    {content && <Card className="p-3 text-sm break-all" data-testid="qr-content">Decoded on your device: <span className="font-mono">{content}</span><p className="text-xs text-slate-500 mt-1">Links are not opened and no payment is started.</p></Card>}
    <Go busy={busy} disabled={!content} onClick={() => run("/cyber/qr", { content, source: "image" })} data-testid="qr-scan">Check QR content</Go>
    {res && <ScanResult s={res} />}
  </div>);
}

function MessageTab({ initial, onDone }) {
  const [text, setText] = useState(initial || "");
  const [channel, setChannel] = useState("sms");
  const { busy, res, run } = useScan(onDone);
  return (<div className="space-y-3">
    <NativeSelect value={channel} onChange={(e) => setChannel(e.target.value)} data-testid="msg-channel"><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="other">Other</option></NativeSelect>
    <Textarea rows={6} placeholder="Paste the suspicious message" value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} data-testid="msg-input" />
    <p className="text-xs text-slate-500">The text is sent to Google Gemini for analysis. Remove personal details you don't need to share.</p>
    <Go busy={busy} disabled={text.trim().length < 5} onClick={() => run("/cyber/message", { text, channel })} data-testid="msg-scan">Analyse message</Go>
    {res && <ScanResult s={res} />}
  </div>);
}

function ScreenshotTab({ initialFile, onDone }) {
  const api = useApi();
  const navigate = useNavigate();
  const [file, setFile] = useState(initialFile || null);
  const [consent, setConsent] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const { busy, res, run } = useScan(onDone);
  const submit = () => { const fd = new FormData(); fd.append("file", file); fd.append("consent", "true"); run("/cyber/screenshot", fd); };
  const reportWithShot = async () => {
    setAttaching(true);
    try { const fd = new FormData(); fd.append("file", file); const { data } = await api.post("/evidence", fd); navigate(`/citizen/report/new?scan=${res.id}&evidence=${data.id}`); }
    catch (e) { toast.error(errMsg(e)); setAttaching(false); }
  };
  const attachBtn = file && <Button variant="outline" className="h-10" disabled={attaching} onClick={reportWithShot} data-testid="scan-report-with-shot">{attaching ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FilePlus2 className="h-4 w-4 mr-1" />}Report with this screenshot attached</Button>;
  return (<div className="space-y-3">
    <label className="inline-flex items-center h-12 px-4 rounded-md border bg-white cursor-pointer text-sm font-medium"><ImageUp className="h-4 w-4 mr-2" />{file ? file.name : "Choose screenshot (PNG/JPEG/WEBP, max 5 MB)"}
      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="shot-upload" /></label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="h-5 w-5 mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="shot-consent" />
      I agree to send this screenshot to Google Gemini for analysis. It is not stored by CrimeReport-AI; only the result is saved to my private history.</label>
    <Go busy={busy} disabled={!file || !consent} onClick={submit} data-testid="shot-scan">Analyse screenshot</Go>
    {res && <ScanResult s={res} extraAction={attachBtn} />}
    {res && <p className="text-xs text-slate-500">"Report with this screenshot attached" stores the screenshot privately in your Evidence Vault, only if you tap it.</p>}
  </div>);
}

function FileTab({ onDone }) {
  const [info, setInfo] = useState(null);
  const [hashing, setHashing] = useState(false);
  const { busy, res, run } = useScan(onDone);
  const pick = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 300 * 1024 * 1024) return toast.error("File too large to hash in the browser (max 300 MB)");
    setHashing(true);
    const buf = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
    setInfo({ sha256: [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""), filename: f.name, size: f.size });
    setHashing(false);
  };
  return (<div className="space-y-3">
    <label className="inline-flex items-center h-12 px-4 rounded-md border bg-white cursor-pointer text-sm font-medium"><FileSearch className="h-4 w-4 mr-2" />Choose file or APK<input type="file" className="hidden" onChange={pick} data-testid="file-upload" /></label>
    <p className="text-xs text-slate-500">The file never leaves your device and is never opened. Only its SHA-256 fingerprint is checked against VirusTotal.</p>
    {hashing && <p className="text-sm"><Loader2 className="inline h-4 w-4 animate-spin mr-1" />Calculating fingerprint…</p>}
    {info && <p className="text-sm break-all" data-testid="file-hash">{info.filename} · SHA-256 <span className="font-mono">{info.sha256}</span></p>}
    <Go busy={busy} disabled={!info} onClick={() => run("/cyber/file-hash", info)} data-testid="file-scan">Check reputation</Go>
    {res && <ScanResult s={res} />}
  </div>);
}

function History({ items, reload }) {
  const api = useApi();
  const [open, setOpen] = useState(null);
  const del = async (id) => { await api.delete(`/cyber/history/${id}`); reload(); };
  const clear = async () => { if (window.confirm("Delete all your scan history?")) { await api.delete("/cyber/history"); reload(); } };
  return (
    <Card className="p-4 space-y-2" data-testid="scan-history">
      <div className="flex items-center justify-between"><p className="font-bold text-blue-950">My scan history (private)</p>
        {items.length > 0 && <Button variant="ghost" className="h-9 text-red-700" onClick={clear} data-testid="history-clear"><Trash2 className="h-4 w-4 mr-1" />Delete all</Button>}</div>
      {items.length === 0 && <p className="text-sm text-slate-500">No scans yet.</p>}
      {items.map((s) => (
        <div key={s.id} className="border rounded-xl p-3">
          <div className="flex items-center justify-between gap-2">
            <button className="text-left min-w-0" onClick={() => setOpen(open === s.id ? null : s.id)} data-testid="history-item">
              <p className="text-sm font-semibold text-blue-950 truncate">{s.summary}</p><p className="text-xs text-slate-500">{s.kind} · {(STATUS[s.status] || STATUS.unknown).label} · {fmtDate(s.created_at)}</p></button>
            <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" onClick={() => del(s.id)} aria-label="Delete scan" data-testid="history-delete"><Trash2 className="h-4 w-4" /></Button>
          </div>
          {open === s.id && <div className="mt-3"><ScanResult s={s} /></div>}
        </div>))}
    </Card>
  );
}

export default function CyberShield() {
  const api = useApi();
  const [params] = useSearchParams();
  const [items, setItems] = useState([]);
  const [shared, setShared] = useState(null);
  const sharedUrl = params.get("url") || (/^https?:\/\/\S+$/.test(params.get("text") || "") ? params.get("text") : "");
  const sharedText = [params.get("title"), params.get("text")].filter(Boolean).join("\n");
  const [tab, setTab] = useState(params.get("shared") === "file" ? "shot" : sharedUrl ? "url" : sharedText ? "msg" : "url");
  const reload = useCallback(() => api.get("/cyber/history").then(({ data }) => setItems(data)).catch(() => {}), [api]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (params.get("shared") !== "file" || !("caches" in window)) return;
    caches.open("share-target").then(async (c) => {
      const r = await c.match("/shared-file");
      if (r) { const b = await r.blob(); setShared(new File([b], r.headers.get("x-name") || "shared.png", { type: b.type })); await c.delete("/shared-file"); }
    });
  }, [params]);
  const T = ({ v, icon: Icon, label }) => <TabsTrigger value={v} className="h-10 gap-1.5" data-testid={`cyber-tab-${v}`}><Icon className="h-4 w-4" />{label}</TabsTrigger>;
  return (
    <div className="max-w-4xl space-y-4" data-testid="cyber-shield-page">
      <PageTitle title="Cyber Shield" subtitle="Check links, QR/UPI codes, messages, screenshots and files before you trust them." />
      {(sharedUrl || sharedText || shared) && <p className="text-sm bg-emerald-50 text-emerald-800 rounded-xl p-3">Shared content loaded. Review it, then tap the check button — nothing is sent automatically.</p>}
      <Card className="p-4 sm:p-5">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex flex-wrap justify-start gap-1 mb-4">
            <T v="url" icon={Link2} label="Link" /><T v="qr" icon={QrCode} label="QR / UPI" /><T v="msg" icon={MessageSquareWarning} label="Message" /><T v="shot" icon={ImageUp} label="Screenshot" /><T v="file" icon={FileSearch} label="File / APK" />
          </TabsList>
          <TabsContent value="url"><UrlTab initial={sharedUrl} onDone={reload} /></TabsContent>
          <TabsContent value="qr"><QrTab onDone={reload} /></TabsContent>
          <TabsContent value="msg"><MessageTab initial={sharedUrl ? "" : sharedText} onDone={reload} /></TabsContent>
          <TabsContent value="shot"><ScreenshotTab key={shared?.name || "none"} initialFile={shared} onDone={reload} /></TabsContent>
          <TabsContent value="file"><FileTab onDone={reload} /></TabsContent>
        </Tabs>
      </Card>
      <History items={items} reload={reload} />
    </div>
  );
}
