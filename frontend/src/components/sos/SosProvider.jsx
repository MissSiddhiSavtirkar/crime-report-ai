import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useApi, errMsg } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { ShakeCountdown, useShakeDetector } from "@/components/sos/Shake";

const SosCtx = createContext(null);
export const useSos = () => useContext(SosCtx);
const MAX_CHUNKS = 60;
const MAX_POINTS = 30;

export function SosProvider({ children }) {
  const api = useApi();
  const { me } = useMe();
  const prefs = me.profile || {};
  const [session, setSession] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [geo, setGeo] = useState("idle");
  const [rec, setRec] = useState({ state: "off", uploaded: 0, pending: 0 });
  const [online, setOnline] = useState(navigator.onLine);
  const [countdown, setCountdown] = useState(0);
  const s = useRef({ watch: null, recorder: null, stream: null, queue: [], seq: 0, points: [], sid: null, uploading: false });

  const post = useCallback((path, body) => api.post(`/sos/${s.current.sid}${path}`, body).catch(() => null), [api]);

  const flushAudio = useCallback(async () => {
    const st = s.current;
    if (st.uploading || !st.sid) return;
    st.uploading = true;
    while (st.queue.length && navigator.onLine) {
      const c = st.queue[0];
      const fd = new FormData();
      fd.append("file", c.blob, `segment${c.seq}.${c.blob.type.includes("mp4") ? "m4a" : c.blob.type.includes("ogg") ? "ogg" : "webm"}`);
      fd.append("seq", c.seq);
      fd.append("recorded_at", c.at);
      fd.append("duration_ms", c.ms);
      try { await api.post(`/sos/${st.sid}/audio`, fd); st.queue.shift(); setRec((r) => ({ ...r, uploaded: r.uploaded + 1, pending: st.queue.length })); }
      catch (e) { if (e?.response && e.response.status < 500 && e.response.status !== 429) { st.queue.shift(); setRec((r) => ({ ...r, pending: st.queue.length })); } else break; }
    }
    st.uploading = false;
  }, [api]);

  const flushPoints = useCallback(async () => {
    const st = s.current;
    if (!st.sid || !st.points.length || !navigator.onLine) return;
    const batch = st.points.splice(0, MAX_POINTS);
    try { await api.post(`/sos/${st.sid}/location`, { points: batch }); }
    catch (e) { if (!e?.response || e.response.status >= 500) st.points = [...batch, ...st.points].slice(-MAX_POINTS); }
  }, [api]);

  const stopRecording = useCallback((reason = "recording_stopped") => {
    const st = s.current;
    st.recording = false;
    clearTimeout(st.segTimer);
    if (st.recorder && st.recorder.state !== "inactive") st.recorder.stop();
    else st.stream?.getTracks().forEach((t) => t.stop());
    st.recorder = null;
    setRec((r) => (r.state === "recording" ? { ...r, state: "stopped" } : r));
    if (st.sid) post("/event", { type: reason });
  }, [post]);

  const startRecording = useCallback(async () => {
    const st = s.current;
    if (st.recording) return;
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      setRec((r) => ({ ...r, state: "unsupported" }));
      post("/event", { type: "recording_failed", detail: "This browser cannot record audio" });
      return;
    }
    try {
      st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
      const track = st.stream.getAudioTracks()[0];
      if (track) {
        track.onended = () => { if (st.recording) { post("/event", { type: "recording_interrupted", detail: "Microphone was released by the system" }); setRec((r) => ({ ...r, state: "interrupted" })); } };
        track.onmute = () => st.recording && post("/event", { type: "recording_interrupted", detail: "Microphone muted by the system" });
      }
      st.recording = true;
      // Each 15s segment is a separate, complete recording, so every file plays on its own.
      const segment = () => {
        if (!st.recording || !st.stream) return;
        const recorder = new MediaRecorder(st.stream, mime ? { mimeType: mime } : undefined);
        const parts = [];
        const t0 = Date.now();
        recorder.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
        recorder.onstop = () => {
          const type = (recorder.mimeType || mime || "audio/webm").split(";")[0];
          const blob = new Blob(parts, { type });
          if (blob.size >= 1000) {
            if (st.queue.length >= MAX_CHUNKS) { st.queue.shift(); post("/event", { type: "recording_interrupted", detail: "Offline buffer full; oldest unsent segment dropped" }); }
            st.queue.push({ blob, seq: Math.max(0, Math.floor((t0 - st.startedAt) / 1000)), at: new Date(t0).toISOString(), ms: Date.now() - t0 });
            setRec((r) => ({ ...r, pending: st.queue.length }));
            flushAudio();
          }
          if (st.recording) segment();
          else st.stream?.getTracks().forEach((t) => t.stop());
        };
        recorder.onerror = () => post("/event", { type: "recording_interrupted" });
        recorder.start(1000);
        st.recorder = recorder;
        st.segTimer = setTimeout(() => recorder.state === "recording" && recorder.stop(), 15000);
      };
      segment();
      setRec((r) => ({ ...r, state: "recording" }));
      post("/event", { type: "recording_started", detail: mime || "browser default format" });
    } catch (err) {
      st.recording = false;
      setRec((r) => ({ ...r, state: "denied" }));
      post("/event", { type: "recording_failed", detail: err?.name === "NotAllowedError" ? "Microphone permission denied" : "Microphone unavailable" });
    }
  }, [post, flushAudio]);

  const startLocation = useCallback(() => {
    const st = s.current;
    if (st.watch !== null) return;
    if (!navigator.geolocation) { setGeo("unsupported"); post("/event", { type: "location_unavailable", detail: "Not supported" }); return; }
    setGeo("waiting");
    let first = true;
    st.watch = navigator.geolocation.watchPosition((p) => {
      setGeo("watching");
      st.points.push({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, client_ts: new Date(p.timestamp).toISOString() });
      st.points = st.points.slice(-MAX_POINTS);
      if (first) { first = false; flushPoints(); }
    }, (err) => {
      setGeo(err.code === 1 ? "denied" : "unavailable");
      post("/event", { type: err.code === 1 ? "location_denied" : "location_unavailable" });
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }, [post, flushPoints]);

  const stopEngines = useCallback(() => {
    const st = s.current;
    if (st.watch !== null) navigator.geolocation.clearWatch(st.watch);
    st.watch = null;
    setGeo("idle");
    if (st.recording) stopRecording("recording_stopped");
  }, [stopRecording]);

  const engage = useCallback((sess) => {
    s.current.sid = sess.id;
    s.current.startedAt = new Date(sess.started_at).getTime();
    if (sess.share_location) startLocation();
    if (sess.audio_opt_in && prefs.audio_opt_in) startRecording();
  }, [startLocation, startRecording, prefs.audio_opt_in]);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get("/sos/active");
      setSession(data.session);
      setAlerts(data.alerts || []);
      if (data.session) setRec((r) => ({ ...r, uploaded: data.evidence_count || 0 }));
      if (data.session && !s.current.sid) engage(data.session);
      if (!data.session && s.current.sid) { stopEngines(); s.current.sid = null; }
    } catch { /* keep state; next poll retries */ }
  }, [api, engage, stopEngines]);

  const start = useCallback(async (method = "button", mode) => {
    if (!navigator.onLine) { toast.error("You are offline — the SOS alert has NOT been sent. Call 112 now."); return null; }
    try {
      const { data } = await api.post("/sos", { method, mode });
      setSession(data);
      engage(data);
      setTimeout(refresh, 2500);
      return data;
    } catch (e) { toast.error(`SOS not sent: ${errMsg(e)}. Call 112.`); return null; }
  }, [api, engage, refresh]);

  const end = useCallback(async (pin) => {
    const sid = s.current.sid || session?.id;
    const { data } = await api.post(`/sos/${sid}/end`, { pin: pin || null });
    stopEngines();
    await flushPoints();
    setTimeout(async () => { await flushAudio(); s.current.sid = null; }, 4000);
    setSession(null);
    setAlerts([]);
    return data;
  }, [api, session, stopEngines, flushPoints, flushAudio]);

  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { const t = setInterval(() => { flushPoints(); flushAudio(); }, 10000); return () => clearInterval(t); }, [flushPoints, flushAudio]);
  useEffect(() => {
    const on = () => { setOnline(true); if (s.current.sid) { post("/event", { type: "connection_restored" }); flushPoints(); flushAudio(); } };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [post, flushPoints, flushAudio]);
  useEffect(() => () => stopEngines(), [stopEngines]);

  useShakeDetector(!!prefs.shake_enabled && !session && countdown === 0, () => setCountdown(5));

  const value = { session, alerts, geo, rec, online, start, end, refresh, stopRecording, queued: s.current.points.length, prefs };
  return (
    <SosCtx.Provider value={value}>
      {children}
      {countdown > 0 && <ShakeCountdown seconds={countdown} silent={prefs.sos_mode === "silent"} onCancel={() => setCountdown(0)} onFire={() => { setCountdown(0); start("shake"); }} />}
    </SosCtx.Provider>
  );
}
