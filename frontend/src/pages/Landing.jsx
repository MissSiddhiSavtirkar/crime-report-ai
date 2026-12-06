import { Link } from "react-router-dom";
import { Show } from "@clerk/react";
import { ShieldCheck, Siren, FileText, Building2, Mic, ShieldAlert, Lock, Info, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { Card, HelplineCards, PlannedBadge, LiveBadge } from "@/components/common";

const PILLARS = [
  { name: "Prevent", icon: ShieldCheck, cls: "text-emerald-600 bg-emerald-50", text: "Cyber Shield helps spot fraud links, UPI scams and suspicious messages." },
  { name: "Protect", icon: Siren, cls: "text-red-600 bg-red-50", text: "Emergency SOS with trusted guardians and consent-based safety tools." },
  { name: "Report", icon: FileText, cls: "text-blue-600 bg-blue-50", text: "Simple, guided crime reporting with a reference number for tracking." },
  { name: "Respond", icon: Building2, cls: "text-blue-950 bg-slate-100", text: "Station-based routing and a command center to manage complaints." },
];

const FEATURES = [
  { name: "Intelligent crime reporting", desc: "Guided form, location help, review before submit, 24-hour private drafts.", live: true },
  { name: "Complaint tracking", desc: "Reference numbers, status history and officer remarks.", live: true },
  { name: "Station-based routing", desc: "Reports routed to the configured demo station for the district.", live: true },
  { name: "Trusted guardians", desc: "Up to 5 people; SOS email alerts with a private, expiring tracking link.", live: true },
  { name: "Emergency SOS", desc: "Normal and Silent SOS, Shake-to-Alert, live GPS while the app is open, PIN-protected stop.", live: true },
  { name: "Evidence Vault", desc: "Consent-based SOS audio backups and private uploads with SHA-256 integrity hashes.", live: true },
  { name: "Police emergency dashboard", desc: "Station-only live map, timeline and recorded demo response actions.", live: true },
  { name: "Guardian AI voice assistant", desc: "Real-time voice in English, Hindi, Marathi or Hinglish; prepares complaints and helps with SOS, always asking before acting.", live: true },
  { name: "Cyber Shield", desc: "Link, QR/UPI, scam message, screenshot and file-hash checks.", live: true },
  { name: "Installable app", desc: "Add to home screen on Android, iPhone and desktop; share suspicious links straight to Cyber Shield.", live: true },
];

function Header() {
  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <Logo />
        <div className="flex items-center gap-2">
          <Show when="signed-out">
            <Button asChild variant="ghost" className="h-11 hidden sm:inline-flex"><Link to="/sign-in" data-testid="nav-citizen-login">Citizen login</Link></Button>
            <Button asChild className="h-11 bg-blue-600 hover:bg-blue-700"><Link to="/sign-up" data-testid="nav-register">Register</Link></Button>
          </Show>
          <Show when="signed-in">
            <Button asChild className="h-11 bg-blue-600 hover:bg-blue-700"><Link to="/app" data-testid="nav-dashboard">Open dashboard</Link></Button>
          </Show>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="max-w-6xl mx-auto px-4 pt-12 pb-10 sm:pt-16 grid lg:grid-cols-[1.2fr_1fr] gap-10 items-center">
      <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
        <p className="text-sm font-semibold text-blue-600 mb-3">CrimeReport-AI · Your Intelligent Safety Companion</p>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-blue-950 tracking-tight leading-[1.05]">Your Safety.<br />Our Priority.</h1>
        <p className="text-base sm:text-lg text-slate-600 mt-5 max-w-xl">One simple place to report crimes, track your complaints and prepare your emergency safety network — built for people of every age.</p>
        <div className="flex flex-col sm:flex-row gap-3 mt-8">
          <Button asChild className="h-12 px-6 text-base bg-blue-600 hover:bg-blue-700"><Link to="/sign-up" data-testid="hero-register">Create citizen account <ArrowRight className="h-4 w-4 ml-2" /></Link></Button>
          <Button asChild variant="outline" className="h-12 px-6 text-base"><Link to="/sign-in" data-testid="hero-login">Citizen login</Link></Button>
          <Button asChild variant="outline" className="h-12 px-6 text-base"><Link to="/police/login" data-testid="hero-police-login"><Building2 className="h-4 w-4 mr-2" />Police login</Link></Button>
        </div>
      </div>
      <Card className="p-5 sm:p-6 border-red-100" data-testid="hero-helplines">
        <div className="flex items-center gap-2 mb-1"><ShieldAlert className="h-5 w-5 text-red-600" /><p className="font-bold text-blue-950">In danger right now?</p></div>
        <p className="text-sm text-slate-500 mb-4">Call the official helplines directly. No login needed.</p>
        <HelplineCards />
      </Card>
    </section>
  );
}

function Pillars() {
  return (
    <section className="max-w-6xl mx-auto px-4 py-10" data-testid="pillars-section">
      <h2 className="text-base md:text-lg font-bold text-blue-950 mb-5">Four pillars of safety</h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PILLARS.map((p) => (
          <Card key={p.name} className="p-5">
            <span className={`h-12 w-12 rounded-xl grid place-items-center mb-4 ${p.cls}`}><p.icon className="h-6 w-6" /></span>
            <p className="text-lg font-bold text-blue-950">{p.name}</p>
            <p className="text-sm text-slate-600 mt-1">{p.text}</p>
          </Card>
        ))}
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className="max-w-6xl mx-auto px-4 py-10 grid lg:grid-cols-[1fr_1.3fr] gap-6" data-testid="features-section">
      <Card className="p-6 bg-indigo-600 border-indigo-600 text-white">
        <span className="h-14 w-14 rounded-2xl bg-white/15 grid place-items-center mb-4"><Mic className="h-7 w-7" /></span>
        <p className="text-sm font-semibold text-indigo-100">Guardian AI</p>
        <p className="text-2xl font-bold mt-1">Just speak. I'll help you.</p>
        <p className="text-indigo-100 mt-3 text-sm">A real-time voice assistant that will connect every safety feature and act only with your explicit permission.</p>
        <span className="inline-block mt-5 text-xs font-semibold bg-white/15 rounded-full px-3 py-1">Available after sign-in</span>
      </Card>
      <Card className="p-6">
        <h2 className="text-base md:text-lg font-bold text-blue-950 mb-4">What works today vs. what's coming</h2>
        <ul className="divide-y">
          {FEATURES.map((f) => (
            <li key={f.name} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div><p className="font-semibold text-blue-950">{f.name}</p><p className="text-sm text-slate-500">{f.desc}</p></div>
              <div className="shrink-0">{f.live ? <LiveBadge /> : <PlannedBadge />}</div>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function Trust() {
  return (
    <section className="max-w-6xl mx-auto px-4 py-10 grid md:grid-cols-2 gap-4">
      <Card className="p-6" id="privacy" data-testid="privacy-section">
        <div className="flex items-center gap-2 mb-3"><Lock className="h-5 w-5 text-blue-600" /><h2 className="text-base md:text-lg font-bold text-blue-950">Privacy first</h2></div>
        <ul className="space-y-2 text-sm text-slate-600">
          {["Your identity stays confidential — other citizens and the public never see your reports.", "Only the police station assigned to your case can see your contact details.", "ID card text is read on your device; images are never uploaded or stored.", "Administrator access to personal records is restricted and logged."].map((t) => (
            <li key={t} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />{t}</li>))}
        </ul>
        <Link to="/privacy" className="inline-block mt-4 text-sm font-semibold text-blue-600" data-testid="privacy-link">Read the privacy notice →</Link>
      </Card>
      <Card className="p-6 border-amber-200 bg-amber-50/40" data-testid="disclaimer-section">
        <div className="flex items-center gap-2 mb-3"><Info className="h-5 w-5 text-amber-600" /><h2 className="text-base md:text-lg font-bold text-blue-950">Prototype disclaimer</h2></div>
        <p className="text-sm text-slate-700">CrimeReport-AI is an independent hackathon prototype. It is <b>not</b> affiliated with any government or police department. Submitting a report here does <b>not</b> register an official FIR and does <b>not</b> dispatch police. Police stations shown are fictional demonstration records. In an emergency, always call <b>112</b>. For cyber fraud, call <b>1930</b>.</p>
      </Card>
    </section>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden" data-testid="landing-page">
      <Header />
      <Hero />
      <Pillars />
      <Features />
      <Trust />
      <footer className="border-t border-slate-200 bg-white mt-6">
        <div className="max-w-6xl mx-auto px-4 py-8 flex flex-col sm:flex-row justify-between gap-4 text-sm text-slate-500">
          <p>© 2026 CrimeReport-AI · Hackathon prototype</p>
          <div className="flex flex-wrap gap-4">
            <Link to="/help" data-testid="footer-help">Emergency help</Link>
            <Link to="/privacy" data-testid="footer-privacy">Privacy</Link>
            <Link to="/police/login" data-testid="footer-police-login">Police station login</Link>
            <Link to="/admin/login" data-testid="footer-admin-login">Restricted admin login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
