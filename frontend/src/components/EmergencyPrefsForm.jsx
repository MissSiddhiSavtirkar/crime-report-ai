import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Mic, MapPin, Info, Vibrate, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useApi, errMsg } from "@/lib/api";
import { requestMotionPermission } from "@/components/sos/Shake";
import { reverseDistrict, currentPosition } from "@/lib/geo";

const Toggle = ({ icon: Icon, title, desc, checked, onChange, testid }) => (
  <label className="flex items-start justify-between gap-4 p-4 rounded-xl border bg-white">
    <span className="flex gap-3"><Icon className="h-5 w-5 text-red-600 mt-0.5 shrink-0" />
      <span><span className="block font-semibold text-blue-950">{title}</span><span className="block text-sm text-slate-500">{desc}</span></span></span>
    <Switch checked={checked} onCheckedChange={onChange} data-testid={testid} />
  </label>
);

function usePermissions() {
  const [perm, setPerm] = useState({ geolocation: "unknown", microphone: "unknown" });
  useEffect(() => {
    ["geolocation", "microphone"].forEach((name) => navigator.permissions?.query({ name }).then((r) => setPerm((p) => ({ ...p, [name]: r.state }))).catch(() => {}));
  }, []);
  return perm;
}

export function SosPinForm({ hasPin, onSaved }) {
  const api = useApi();
  const [pin, setPin] = useState("");
  const [cur, setCur] = useState("");
  const save = async () => {
    try { await api.put("/citizen/sos-pin", { pin, current_pin: cur || null }); toast.success("SOS PIN saved"); setPin(""); setCur(""); onSaved?.(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="p-4 rounded-xl border bg-white space-y-3" data-testid="sos-pin-form">
      <p className="font-semibold text-blue-950 flex items-center gap-2"><KeyRound className="h-5 w-5 text-red-600" />SOS deactivation PIN {hasPin && <span className="text-xs text-emerald-700">(set)</span>}</p>
      <p className="text-sm text-slate-500">4–8 digits. Needed to stop an active SOS, so someone else holding your phone can't quietly cancel it.</p>
      <div className="grid sm:grid-cols-3 gap-2">
        {hasPin && <Input type="password" inputMode="numeric" placeholder="Current PIN" className="h-11" value={cur} onChange={(e) => setCur(e.target.value)} data-testid="sos-pin-current" />}
        <Input type="password" inputMode="numeric" placeholder="New PIN" className="h-11" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} data-testid="sos-pin-new" />
        <Button variant="outline" className="h-11" disabled={pin.length < 4} onClick={save} data-testid="sos-pin-save">Save PIN</Button>
      </div>
    </div>
  );
}

const ModeOption = ({ value, current, onChange, title, desc }) => (
  <button type="button" onClick={() => onChange(value)} data-testid={`sos-mode-${value}`}
    className={`text-left p-4 rounded-xl border-2 transition-colors ${current === value ? "border-red-600 bg-red-50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
    <p className="font-semibold text-blue-950">{title}</p>
    <p className="text-sm text-slate-500">{desc}</p>
  </button>
);

export const EmergencyPrefsForm = ({ profile, onSaved, onSkip, saveLabel = "Save preferences" }) => {
  const api = useApi();
  const [mode, setMode] = useState(profile?.sos_mode || "normal");
  const [audio, setAudio] = useState(!!profile?.audio_opt_in);
  const [shake, setShake] = useState(!!profile?.shake_enabled);
  const [share, setShare] = useState(profile?.share_location ?? true);
  const [district, setDistrict] = useState(profile?.emergency_district || "");
  const perm = usePermissions();
  const [busy, setBusy] = useState(false);
  const toggleShake = async (v) => {
    if (v && (await requestMotionPermission()) !== "granted") return toast.error("Motion sensors are not available or permission was denied on this device.");
    setShake(v);
  };

  const save = async (completed) => {
    setBusy(true);
    try {
      const { data } = await api.put("/citizen/emergency-prefs", { sos_mode: mode, audio_opt_in: audio, shake_enabled: shake, share_location: share, emergency_district: district.trim() || null, completed });
      toast.success(completed ? "Emergency preferences saved" : "You can finish emergency setup later");
      onSaved?.(data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="emergency-prefs-form">
      <div>
        <p className="font-semibold text-blue-950 mb-2">Preferred SOS mode</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <ModeOption value="normal" current={mode} onChange={setMode} title="Normal SOS" desc="Visible alert screen with clear on-screen confirmation." />
          <ModeOption value="silent" current={mode} onChange={setMode} title="Silent SOS" desc="Discreet alert without a prominent screen or siren." />
        </div>
      </div>
      <Toggle icon={Mic} title="Allow emergency audio recording" desc="Optional, off by default. Records only during an SOS you trigger, with microphone permission. The browser shows a recording indicator." checked={audio} onChange={setAudio} testid="audio-opt-in-switch" />
      <Toggle icon={MapPin} title="Share my live location during SOS" desc="Sent to the assigned demo station and your guardians' private tracking link only while SOS is active." checked={share} onChange={setShare} testid="share-location-switch" />
      <Toggle icon={Vibrate} title="Shake-to-Alert" desc="Shake the phone firmly to start a 5-second SOS countdown you can cancel. Works only while the app is open." checked={shake} onChange={toggleShake} testid="shake-switch" />
      <div className="p-4 rounded-xl border bg-white space-y-2">
        <p className="font-semibold text-blue-950">Emergency district</p>
        <p className="text-sm text-slate-500">Used to route SOS alerts to the responsible demo station. If empty or ambiguous, alerts go to the administrator review queue.</p>
        <Input className="h-11" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Demoville" maxLength={80} data-testid="emergency-district-input" />
        <Button type="button" variant="outline" className="h-11" data-testid="detect-district" onClick={async () => {
          try { const c = await currentPosition(); const d = await reverseDistrict(c.latitude, c.longitude); if (!d) return toast.error("Could not detect a district here"); if (window.confirm(`Detected district: ${d}. Use it for SOS routing?`)) setDistrict(d); }
          catch (e) { toast.error(e.message); }
        }}><MapPin className="h-4 w-4 mr-2" />Detect from my location</Button>
        <p className="text-xs text-slate-500">Uses OpenStreetMap to look up your current district. You can always type it yourself.</p>
      </div>
      <div className="flex gap-3 p-4 rounded-xl bg-blue-50 text-sm text-blue-950">
        <Info className="h-5 w-5 text-blue-600 shrink-0" />
        <p data-testid="permission-status">Browser permissions — location: <b>{perm.geolocation}</b>, microphone: <b>{perm.microphone}</b>. Your browser asks when SOS first needs them. SOS still works without them. Browsers cannot record or track after the app is closed, the screen locks or the phone is off.</p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <Button className="h-12 px-6 text-base bg-blue-600 hover:bg-blue-700" disabled={busy} onClick={() => save(true)} data-testid="emergency-prefs-save">
          {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{saveLabel}
        </Button>
        {onSkip && <Button variant="ghost" className="h-12" disabled={busy} onClick={() => save(false)} data-testid="emergency-prefs-skip">Skip for now</Button>}
      </div>
    </div>
  );
};
