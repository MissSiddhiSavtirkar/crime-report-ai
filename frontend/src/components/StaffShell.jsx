import { Outlet, Link } from "react-router-dom";
import { useClerk } from "@clerk/react";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/Logo";
import { NotificationsBell } from "@/components/NotificationsBell";
import { Button } from "@/components/ui/button";
import { useMe } from "@/context/MeContext";

export default function StaffShell() {
  const { me } = useMe();
  const { signOut } = useClerk();
  const label = me.role === "police" ? me.station?.name : "Administrator";
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-4 flex items-center justify-between gap-3">
          <Link to="/app" data-testid="staff-home-link"><Logo /></Link>
          <div className="flex items-center gap-2 min-w-0">
            <div className="hidden md:block text-right min-w-0">
              <p className="text-sm font-semibold text-blue-950 truncate" data-testid="staff-identity">{label}</p>
              <p className="text-xs text-slate-500">{me.role === "police" ? `Police Command Center · ${me.station?.station_code}` : "Restricted admin panel"}</p>
            </div>
            {me.role === "police" && <NotificationsBell />}
            <Button variant="outline" className="h-11" data-testid="staff-signout" onClick={() => signOut({ redirectUrl: "/" })}>
              <LogOut className="h-4 w-4 sm:mr-2" /><span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-6 lg:py-8"><Outlet /><p className="mt-10 text-xs text-slate-500">Hackathon prototype — demonstration stations and response actions only; not connected to real police dispatch or government systems.</p></main>
    </div>
  );
}
