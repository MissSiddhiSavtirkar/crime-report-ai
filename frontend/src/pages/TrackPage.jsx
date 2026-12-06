import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { ShieldAlert, Clock, MapPin } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Card, HelplineCards } from "@/components/common";
import { MapView, isStale } from "@/components/MapView";
import { fmtDate } from "@/lib/api";

export default function TrackPage() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/track/${token}`)
    .then(({ data }) => { setD(data); setErr(""); })
    .catch((e) => setErr(e?.response?.data?.detail || "Could not load emergency status. Retrying…")), [token]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  const loc = d?.last_location;
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden" data-testid="track-page">
      <header className="bg-white border-b"><div className="max-w-3xl mx-auto px-4 h-16 flex items-center"><Logo /></div></header>
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <Card className="p-5 border-red-200">
          <div className="flex items-center gap-2"><ShieldAlert className="h-6 w-6 text-red-600" /><h1 className="text-xl font-bold text-blue-950">Guardian emergency view</h1></div>
          <p className="text-sm text-slate-600 mt-1">If you think they are in danger, call <a href="tel:112" className="font-bold text-red-600">112</a> now. Do not confront a suspected attacker yourself.</p>
        </Card>
        {err && <Card className="p-5" data-testid="track-error"><p className="font-semibold text-blue-950">{err}</p></Card>}
        {d && <>
          <Card className="p-5 space-y-2" data-testid="track-status">
            <p className="text-lg font-bold text-blue-950">{d.citizen_name} — SOS {d.status}</p>
            <p className="text-sm text-slate-600 flex items-center gap-2"><Clock className="h-4 w-4" />Started {fmtDate(d.started_at)}</p>
            <p className="text-sm text-slate-600">Demo station status: <b>{d.response_status}</b> (prototype — not real police dispatch)</p>
            <p className="text-sm text-slate-600 flex items-center gap-2" data-testid="track-location"><MapPin className="h-4 w-4" />
              {!d.location_sharing ? "Location sharing is turned off." : loc ? `${isStale(loc.server_ts) ? "Last known location" : "Live location"} · updated ${fmtDate(loc.server_ts)} · ±${Math.round(loc.accuracy || 0)} m` : "Waiting for the first location update…"}</p>
          </Card>
          {d.history.length > 0 && <MapView points={d.history} height={360} />}
        </>}
        <HelplineCards dense />
        <p className="text-xs text-slate-500">This private link only shows emergency status and location. It expires automatically and stops working when the emergency ends.</p>
      </main>
    </div>
  );
}
