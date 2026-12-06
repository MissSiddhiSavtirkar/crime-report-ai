import { Link } from "react-router-dom";
import { Siren, Mic, FilePlus2, ShieldCheck, FileText, Archive, Users, Phone, ChevronRight, Settings2, ScanFace } from "lucide-react";
import { Card, PlannedBadge, IdentityBadge } from "@/components/common";
import { InstallCard } from "@/components/InstallCard";
import { useMe } from "@/context/MeContext";

const QUICK = [
  { to: "/citizen/report/new", label: "Report Crime", icon: FilePlus2, cls: "text-blue-600 bg-blue-50" },
  { to: "/citizen/cyber-shield", label: "Cyber Shield", icon: ShieldCheck, cls: "text-emerald-600 bg-emerald-50" },
  { to: "/citizen/reports", label: "My Reports", icon: FileText, cls: "text-blue-600 bg-blue-50" },
  { to: "/citizen/evidence", label: "Evidence Vault", icon: Archive, cls: "text-blue-600 bg-blue-50" },
  { to: "/citizen/guardians", label: "My Guardians", icon: Users, cls: "text-blue-600 bg-blue-50" },
  { to: "/citizen/help", label: "Emergency Help", icon: Phone, cls: "text-red-600 bg-red-50" },
];

function SosCard({ profile }) {
  return (
    <Card className="p-5 sm:p-6 border-red-100" data-testid="sos-card">
      <div className="flex flex-col sm:flex-row items-center gap-6">
        <Link to="/citizen/sos" data-testid="sos-button" aria-label="Open Emergency SOS"
          className="h-36 w-36 shrink-0 rounded-full bg-red-600 text-white flex flex-col items-center justify-center shadow-[0_0_0_10px_rgba(220,38,38,0.1)] hover:bg-red-700 transition-colors">
          <Siren className="h-10 w-10" /><span className="text-2xl font-extrabold mt-1">SOS</span>
        </Link>
        <div className="flex-1 text-center sm:text-left">
          <h2 className="text-xl font-bold text-blue-950 mb-1">Emergency SOS</h2>
          <p className="text-slate-600 text-sm">Tap to open, then press and hold to alert your demo station and trusted guardians. Prototype only — for real emergencies also call <a href="tel:112" className="font-bold text-red-600" data-testid="sos-call-112">112</a>.</p>
          <p className="text-sm text-slate-500 mt-2">Mode: <b className="text-blue-950 capitalize">{profile.sos_mode}</b> · Audio: <b className="text-blue-950">{profile.audio_opt_in ? "Allowed" : "Off"}</b> · Shake: <b className="text-blue-950">{profile.shake_enabled ? "On" : "Off"}</b></p>
          <Link to="/citizen/sos/settings" className="inline-flex items-center gap-1 mt-3 text-sm font-semibold text-blue-600" data-testid="sos-settings-link"><Settings2 className="h-4 w-4" />SOS settings</Link>
        </div>
      </div>
    </Card>
  );
}

const GuardianAiCard = () => (
  <Link to="/citizen/guardian-ai" data-testid="guardian-ai-card" className="block">
    <Card className="p-5 sm:p-6 bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700 transition-colors h-full">
      <div className="flex items-center gap-4">
        <span className="h-16 w-16 rounded-2xl bg-white/15 grid place-items-center shrink-0"><Mic className="h-8 w-8" /></span>
        <div>
          <p className="text-lg font-bold">Talk to Guardian AI</p>
          <p className="text-indigo-100">Just speak. I'll help you.</p>
          <span className="inline-block mt-2 text-xs font-semibold bg-white/15 rounded-full px-2.5 py-0.5">Voice · English, हिंदी, मराठी</span>
        </div>
      </div>
    </Card>
  </Link>
);

export default function Dashboard() {
  const { me } = useMe();
  const p = me.profile;
  const first = p.full_name.split(" ")[0];
  return (
    <div className="space-y-6" data-testid="citizen-dashboard">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-slate-500">Welcome back</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-blue-950 tracking-tight" data-testid="dashboard-greeting">Hello, {first}</h1>
        </div>
        <Link to="/onboarding?step=2" className="flex items-center gap-2 text-sm" data-testid="dashboard-identity-status"><ScanFace className="h-4 w-4 text-slate-500" />ID check: <IdentityBadge status={p.identity_status} /></Link>
      </div>
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        <SosCard profile={p} />
        <GuardianAiCard />
      </div>
      <div>
        <h2 className="text-base md:text-lg font-bold text-blue-950 mb-3">Quick access</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {QUICK.map((q) => (
            <Link key={q.to} to={q.to} data-testid={`quick-${q.label.toLowerCase().replace(/\s+/g, "-")}`}>
              <Card className="p-4 h-full hover:border-blue-300 transition-colors flex flex-col gap-3">
                <div className="flex items-start justify-between"><span className={`h-12 w-12 rounded-xl grid place-items-center ${q.cls}`}><q.icon className="h-6 w-6" /></span><ChevronRight className="h-5 w-5 text-slate-300" /></div>
                <div><p className="font-semibold text-blue-950">{q.label}</p>{q.phase && <div className="mt-1"><PlannedBadge phase={q.phase} /></div>}</div>
              </Card>
            </Link>
          ))}
        </div>
      </div>
      {p.emergency_setup !== "completed" && (
        <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-50 border-blue-100" data-testid="finish-setup-banner">
          <p className="text-blue-950 text-sm"><b>Finish your emergency setup</b> — choose your SOS mode and add trusted guardians.</p>
          <Link to="/citizen/sos/settings" className="text-sm font-semibold text-blue-600" data-testid="finish-setup-link">Set up now →</Link>
        </Card>
      )}
      <InstallCard />
    </div>
  );
}
