import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { Mic, MicOff, PhoneOff, Loader2, FilePlus2, Siren, Phone, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card } from "@/components/common";
import { useSos } from "@/components/sos/SosProvider";
import { useApi, errMsg } from "@/lib/api";
import { CATEGORIES } from "@/lib/constants";

const PAGES = { home: "/citizen", report: "/citizen/report/new", my_reports: "/citizen/reports", sos: "/citizen/sos", cyber_shield: "/citizen/cyber-shield",
  evidence: "/citizen/evidence", guardians: "/citizen/guardians", notifications: "/citizen/notifications", profile: "/citizen/profile", help: "/citizen/help" };
const REQUIRED = ["category", "title", "description", "address", "district"];
const missingOf = (d) => REQUIRED.filter((k) => !(d[k] || "").toString().trim() && !(d.category === "Cyber fraud" && (k === "address" || k === "district")));
const FIELDS = ["category", "title", "description", "incident_date", "incident_time", "address", "district", "additional_details"];
const LIMITS = { title: 120, description: 5000, address: 300, district: 80, additional_details: 2000 };
const j = (o) => JSON.stringify(o);
const NOT_CONFIRMED = (ok) => (ok === null ? "Another confirmation is already waiting on screen. Ask the user to answer it first." : "User did not confirm (or the confirmation expired after 60 seconds). Nothing was done.");

function cleanDraft(p) {
  const d = {};
  FIELDS.forEach((k) => {
    let v = typeof p?.[k] === "string" ? p[k].trim() : "";
    if (!v) return;
    if (k === "category") v = CATEGORIES.find((c) => c.toLowerCase() === v.toLowerCase()) || "";
    if (k === "incident_date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) v = "";
    if (k === "incident_time" && !/^\d{2}:\d{2}$/.test(v)) v = "";
    if (v) d[k] = LIMITS[k] ? v.slice(0, LIMITS[k]) : v;
  });
  return d;
}

function Orb({ state }) {
  return (
    <div className="relative h-52 w-52 sm:h-60 sm:w-60 flex items-center justify-center" data-testid="guardian-orb" aria-label={`Guardian AI is ${state}`}>
      <div className={`absolute inset-0 rounded-full bg-indigo-500/15 ${state === "speaking" ? "orb-pulse-fast" : state === "listening" ? "orb-pulse" : ""}`} />
      <div className={`absolute inset-6 rounded-full bg-indigo-500/25 ${state === "thinking" ? "animate-spin-slow" : ""}`} />
      <div className={`relative h-32 w-32 sm:h-36 sm:w-36 rounded-full bg-[#4F46E5] shadow-[0_0_60px_rgba(79,70,229,0.45)] flex items-center justify-center transition-transform duration-300 ${state === "speaking" ? "scale-110" : ""}`}>
        {state === "connecting" ? <Loader2 className="h-10 w-10 text-white animate-spin" /> : <Mic className="h-10 w-10 text-white" />}
      </div>
    </div>
  );
}

function useTools({ api, nav, sos, ask }) {
  const draft = useRef({ id: null, data: {} });
  const added = useRef(new Set());
  return useMemo(() => ({
    navigate_to: async ({ page }) => { if (!PAGES[page]) return "Unknown page"; nav(PAGES[page]); return `Opened ${page}`; },
    save_report_draft: async (p) => {
      const id = p?.draft_id || draft.current.id;
      const data = { ...draft.current.data, ...cleanDraft(p) };
      try {
        const res = id ? await api.put(`/drafts/${id}`, data) : await api.post("/drafts", data);
        draft.current = { id: res.data.id, data };
        return j({ draft_id: res.data.id, saved: data, missing_required: missingOf(data), expires: "24 hours" });
      } catch (e) { return j({ error: errMsg(e) }); }
    },
    submit_report: async ({ draft_id }) => {
      let d;
      try { d = (await api.get(`/drafts/${draft_id || draft.current.id}`)).data; } catch (e) { return j({ error: errMsg(e) }); }
      const data = d.data;
      const missing = missingOf(data);
      if (missing.length) return j({ error: "Missing required details", missing });
      const ok = await ask({ title: "Submit this complaint?", tone: "blue", lines: [`${data.category}: ${data.title}`, data.description, `${data.address || "online / no address"}, ${data.district || "district not given"}`, `${data.incident_date || "date not given"} ${data.incident_time || ""}`] });
      if (!ok) return j({ submitted: false, note: ok === null ? NOT_CONFIRMED(ok) : "User declined. The draft stays private in My Reports for 24 hours." });
      try {
        const { data: r } = await api.post("/reports", { ...data, idempotency_key: `ai-${d.id}`, draft_id: d.id });
        draft.current = { id: null, data: {} };
        return j({ submitted: true, reference: r.reference, assigned_to: r.station_name || "administrator review queue", note: "Demo reference, not an official FIR. Track it in My Reports." });
      } catch (e) { return j({ error: errMsg(e) }); }
    },
    get_my_reports: async () => {
      const { data } = await api.get("/reports");
      return j(data.slice(0, 5).map((r) => ({ reference: r.reference, title: r.title, status: r.status, station: r.station_name || "review queue" })));
    },
    get_report_status: async ({ reference }) => {
      const { data } = await api.get("/reports");
      const r = data.find((x) => x.reference.toLowerCase() === String(reference || "").trim().toLowerCase());
      if (!r) return "No complaint with that reference in this account.";
      const { data: full } = await api.get(`/reports/${r.id}`);
      return j({ reference: r.reference, status: full.status, station: full.station_name || "review queue", recent_updates: full.updates.slice(-3).map((u) => u.text) });
    },
    activate_sos: async () => {
      if (sos.session) return "An SOS is already active.";
      const ok = await ask({ title: "Start Emergency SOS now?", tone: "red", lines: ["Alerts your demo station or the admin queue and your guardians.", "For immediate danger, also call 112."] });
      if (!ok) return NOT_CONFIRMED(ok);
      const s = await sos.start("guardian_ai");
      return s ? `SOS started in ${s.mode} mode. Routed to ${s.station_id ? "a demo station" : "the admin review queue"}.` : "SOS could not be sent. Tell the user to call 112.";
    },
    list_guardians: async () => {
      const { data } = await api.get("/contacts");
      return j(data.map((c) => ({ name: c.name, relationship: c.relationship, has_email: !!c.email })));
    },
    add_guardian: async (p) => {
      const body = { name: String(p?.name || "").trim(), relationship: String(p?.relationship || "").trim(), mobile: String(p?.mobile || "").replace(/[^\d+ -]/g, ""), email: String(p?.email || "").trim() || null };
      const key = j(body);
      if (added.current.has(key)) return "This guardian was already added in this conversation.";
      const ok = await ask({ title: "Add this trusted guardian?", tone: "blue", lines: [`${body.name} (${body.relationship})`, body.mobile, body.email || "no email"] });
      if (!ok) return NOT_CONFIRMED(ok);
      try { await api.post("/contacts", body); added.current.add(key); return "Guardian added."; } catch (e) { return j({ error: errMsg(e) }); }
    },
    get_emergency_history: async () => {
      const { data } = await api.get("/sos");
      return j(data.slice(0, 5).map((s) => ({ started: s.started_at, ended: s.ended_at, mode: s.mode, response: s.response_status, safety: s.safety_status || (s.status === "active" ? "active" : "unconfirmed") })));
    },
    get_latest_scan: async () => {
      const { data } = await api.get("/cyber/history");
      if (!data.length) return "No Cyber Shield scans yet.";
      const s = data[0];
      return j({ type: s.kind, item: s.summary, result: s.status, explanation: s.result.explanation, warnings: s.result.warnings || s.result.indicators, actions: s.result.recommended_actions });
    },
  }), [api, nav, sos, ask]);
}

function ConfirmDialog({ c, onAnswer }) {
  return (
    <Dialog open={!!c} onOpenChange={(o) => !o && onAnswer(false)}>
      <DialogContent data-testid="guardian-confirm-dialog">
        <DialogHeader><DialogTitle>{c?.title}</DialogTitle><DialogDescription>Guardian AI asked to do this. Nothing happens unless you confirm.</DialogDescription></DialogHeader>
        <div className="space-y-1 text-sm text-blue-950 break-words">{c?.lines.map((l, i) => <p key={i}>{l}</p>)}</div>
        <div className="grid grid-cols-2 gap-2 pt-2">
          <Button variant="outline" className="h-12" onClick={() => onAnswer(false)} data-testid="guardian-confirm-no">No</Button>
          <Button className={`h-12 ${c?.tone === "red" ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"}`} onClick={() => onAnswer(true)} data-testid="guardian-confirm-yes">Confirm</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GuardianAI() {
  const api = useApi();
  const nav = useNavigate();
  const sos = useSos();
  const [lines, setLines] = useState([]);
  const [showT, setShowT] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const pending = useRef(false);
  const ask = useCallback((c) => {
    if (pending.current) return Promise.resolve(null);
    pending.current = true;
    return new Promise((resolve) => {
      const finish = (v) => { clearTimeout(t); pending.current = false; setConfirm(null); resolve(v); };
      const t = setTimeout(() => finish(false), 60000);
      setConfirm({ ...c, resolve: finish });
    });
  }, []);
  const clientTools = useTools({ api, nav, sos, ask });
  const conv = useConversation({
    clientTools,
    onMessage: (m) => {
      const who = m.source || m.role;
      if (!m.message) return;
      setThinking(who === "user");
      setLines((l) => [...l.slice(-60), { who: who === "user" ? "You" : "Guardian AI", text: m.message }]);
    },
    onError: (e) => {
      const msg = typeof e === "string" ? e : e?.message || "";
      setErr(/quota|credit|limit|payment|insufficient/i.test(msg) ? "Guardian AI is temporarily unavailable (voice service usage limit reached). Please use Report Crime, SOS or Cyber Shield below." : msg || "Voice connection error. You can retry, or use the manual options below.");
      setThinking(false);
    },
    onDisconnect: (d) => { setThinking(false); if (d?.reason === "error") setErr("The voice connection ended unexpectedly. You can retry, or use the manual options below."); },
  });
  const endRef = useRef(conv.endSession);
  endRef.current = conv.endSession;
  useEffect(() => () => { try { endRef.current(); } catch { /* already closed */ } }, []);
  const connected = conv.status === "connected";
  const state = busy || conv.status === "connecting" ? "connecting" : !connected ? "idle" : conv.isSpeaking ? "speaking" : thinking ? "thinking" : "listening";
  const label = { idle: "Tap start and just speak", connecting: "Connecting…", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking…" }[state];

  const start = async () => {
    setErr(""); setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch { setErr("Microphone permission is needed to talk to Guardian AI. Allow it in your browser settings, or use the manual options below."); setBusy(false); return; }
    try {
      const { data } = await api.get("/guardian/session");
      await conv.startSession({ signedUrl: data.signed_url, dynamicVariables: data.dynamic_variables });
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const answer = (v) => { confirm?.resolve(v); };

  return (
    <div className="max-w-3xl mx-auto space-y-4" data-testid="guardian-ai-page">
      <Card className="p-6 flex flex-col items-center text-center gap-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-blue-950">Talk to Guardian AI</h1>
        <p className="text-sm text-slate-600">Just speak — English, हिंदी, मराठी or Hinglish. I can prepare complaints, check status, explain scans and help with SOS. I always ask before doing anything important.</p>
        <Orb state={state} />
        <p className="font-semibold text-indigo-700" data-testid="guardian-state">{label}</p>
        <p className="text-xs text-slate-500" data-testid="guardian-connection">Connection: {conv.status}{connected && conv.isMuted ? " · microphone muted" : ""}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {!connected ? (
            <Button className="h-14 px-8 text-base bg-[#4F46E5] hover:bg-indigo-700 rounded-full" disabled={busy || conv.status === "connecting"} onClick={start} data-testid="guardian-start">
              {busy ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <Mic className="h-5 w-5 mr-2" />}Start conversation</Button>
          ) : (<>
            <Button variant="outline" className="h-14 px-6 rounded-full" onClick={() => conv.setMuted(!conv.isMuted)} data-testid="guardian-mute">
              {conv.isMuted ? <><MicOff className="h-5 w-5 mr-2" />Unmute</> : <><Mic className="h-5 w-5 mr-2" />Mute</>}</Button>
            <Button className="h-14 px-6 rounded-full bg-slate-800 hover:bg-slate-900" onClick={() => conv.endSession()} data-testid="guardian-end"><PhoneOff className="h-5 w-5 mr-2" />End</Button>
          </>)}
        </div>
        {err && <p className="text-sm text-red-700 max-w-md" data-testid="guardian-error">{err}</p>}
      </Card>
      <Card className="p-4">
        <button className="flex items-center gap-2 text-sm font-semibold text-blue-600" onClick={() => setShowT(!showT)} data-testid="guardian-transcript-toggle">
          {showT ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{showT ? "Hide" : "Show"} transcript</button>
        {showT && <div className="mt-3 space-y-2 max-h-72 overflow-y-auto text-sm" data-testid="guardian-transcript">
          {lines.length === 0 && <p className="text-slate-500">The conversation appears here. It is not saved after you leave this page.</p>}
          {lines.map((l, i) => <p key={i}><b className={l.who === "You" ? "text-blue-950" : "text-indigo-700"}>{l.who}:</b> {l.text}</p>)}
        </div>}
      </Card>
      <Card className="p-4">
        <p className="text-sm font-semibold text-blue-950 mb-2">Prefer not to talk? Do it yourself:</p>
        <div className="grid sm:grid-cols-3 gap-2">
          <Button asChild variant="outline" className="h-12"><Link to="/citizen/report/new"><FilePlus2 className="h-4 w-4 mr-2" />Report manually</Link></Button>
          <Button asChild variant="outline" className="h-12 text-red-700"><Link to="/citizen/sos"><Siren className="h-4 w-4 mr-2" />Emergency SOS</Link></Button>
          <Button asChild variant="outline" className="h-12"><a href="tel:112"><Phone className="h-4 w-4 mr-2" />Call 112</a></Button>
        </div>
        <p className="text-xs text-slate-500 mt-3">Your voice and the conversation are processed by ElevenLabs (and its language model) to run Guardian AI; ElevenLabs may keep conversation records according to the agent's retention settings. CrimeReport-AI does not store the transcript. Guardian AI is a prototype assistant; it is not the police and complaint references are not FIR numbers. In danger, call 112.</p>
      </Card>
      <ConfirmDialog c={confirm} onAnswer={answer} />
    </div>
  );
}

export default function GuardianAIPage() {
  return <ConversationProvider><GuardianAI /></ConversationProvider>;
}
