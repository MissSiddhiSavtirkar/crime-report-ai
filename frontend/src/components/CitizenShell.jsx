import { NavLink, Outlet, Link } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Home, FileText, Mic, ShieldCheck, User, FilePlus2, Users, Phone, Siren, Archive } from "lucide-react";
import { Logo } from "@/components/Logo";
import { NotificationsBell } from "@/components/NotificationsBell";

const MOBILE = [
  { to: "/citizen", label: "Home", icon: Home, end: true },
  { to: "/citizen/reports", label: "Reports", icon: FileText },
  { to: "/citizen/guardian-ai", label: "Guardian AI", icon: Mic },
  { to: "/citizen/cyber-shield", label: "Cyber Shield", icon: ShieldCheck },
  { to: "/citizen/profile", label: "Profile", icon: User },
];

const SIDE = [
  MOBILE[0],
  { to: "/citizen/report/new", label: "Report Crime", icon: FilePlus2 },
  MOBILE[1],
  { to: "/citizen/guardians", label: "My Guardians", icon: Users },
  { to: "/citizen/sos", label: "SOS Settings", icon: Siren },
  { to: "/citizen/help", label: "Emergency Help", icon: Phone },
  MOBILE[2],
  MOBILE[3],
  { to: "/citizen/evidence", label: "Evidence Vault", icon: Archive },
  MOBILE[4],
];

const slug = (s) => s.toLowerCase().replace(/\s+/g, "-");

export default function CitizenShell() {
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-4 flex items-center justify-between">
          <Link to="/citizen" data-testid="header-home-link"><Logo /></Link>
          <div className="flex items-center gap-1">
            <NotificationsBell />
            <Link to="/citizen/profile" data-testid="header-profile-link" className="hidden sm:grid h-11 w-11 place-items-center rounded-xl hover:bg-slate-100"><User className="h-5 w-5 text-blue-950" /></Link>
            <div className="ml-1"><UserButton /></div>
          </div>
        </div>
      </header>
      <div className="max-w-7xl mx-auto flex">
        <aside className="hidden lg:block w-60 shrink-0 p-4 sticky top-16 h-[calc(100vh-4rem)]">
          <nav className="space-y-1">
            {SIDE.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} data-testid={`sidebar-${slug(n.label)}`}
                className={({ isActive }) => `flex items-center gap-3 px-3 h-11 rounded-xl text-[15px] font-medium transition-colors ${isActive ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-white"}`}>
                <n.icon className="h-5 w-5" /> {n.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <main className="flex-1 min-w-0 px-4 py-6 lg:py-8 pb-28 lg:pb-10">
          <Outlet />
        </main>
      </div>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5" data-testid="mobile-nav">
        {MOBILE.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} data-testid={`mobile-nav-${slug(n.label)}`}
            className={({ isActive }) => `flex flex-col items-center justify-center gap-1 h-16 text-[11px] font-semibold ${isActive ? "text-blue-600" : "text-slate-500"}`}>
            <n.icon className={`h-5 w-5 ${n.label === "Guardian AI" ? "text-indigo-600" : ""}`} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
