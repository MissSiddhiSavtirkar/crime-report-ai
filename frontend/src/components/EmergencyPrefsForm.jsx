import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Mic, MapPin, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApi, errMsg } from "@/lib/api";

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
  const [busy, setBusy] = useState(false);

  const save = async (completed) => {
    setBusy(true);
    try {
      const { data } = await api.put("/citizen/emergency-prefs", { sos_mode: mode, audio_opt_in: audio, completed });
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
      <label className="flex items-start justify-between gap-4 p-4 rounded-xl border bg-white">
        <span className="flex gap-3">
          <Mic className="h-5 w-5 text-red-600 mt-0.5 shrink-0" />
          <span><span className="block font-semibold text-blue-950">Allow emergency audio recording</span>
            <span className="block text-sm text-slate-500">Optional. Off by default. Recording only starts during an SOS you trigger, once Phase 2 is live.</span></span>
        </span>
        <Switch checked={audio} onCheckedChange={setAudio} data-testid="audio-opt-in-switch" />
      </label>
      <div className="flex gap-3 p-4 rounded-xl bg-blue-50 text-sm text-blue-950">
        <Info className="h-5 w-5 text-blue-600 shrink-0" />
        <p>Your browser will ask for <b>microphone</b> <Mic className="inline h-3.5 w-3.5" /> and <b>location</b> <MapPin className="inline h-3.5 w-3.5" /> permission only when these SOS features are released. Nothing is recorded or tracked now.</p>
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
