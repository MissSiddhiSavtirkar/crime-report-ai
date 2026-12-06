import { Link } from "react-router-dom";
import { useClerk } from "@clerk/react";
import { LogOut, CheckCircle2, AlertCircle, ScanFace, Siren, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, PageTitle, IdentityBadge, Pill } from "@/components/common";
import { ProfileForm } from "@/components/ProfileForm";
import { GuardianManager } from "@/components/GuardianManager";
import { EmergencyPrefsForm, SosPinForm } from "@/components/EmergencyPrefsForm";
import { useMe } from "@/context/MeContext";

const Verify = ({ ok, label }) => ok
  ? <Pill className="bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-3 w-3" />{label} verified</Pill>
  : <Pill className="bg-amber-50 text-amber-700"><AlertCircle className="h-3 w-3" />{label} unverified</Pill>;

export function Profile() {
  const { me, refresh } = useMe();
  const { signOut } = useClerk();
  const p = me.profile;
  return (
    <div className="max-w-3xl space-y-5" data-testid="profile-page">
      <PageTitle title="Profile & settings" subtitle={p.email} />
      <Card className="p-5 flex flex-wrap gap-2" data-testid="contact-verification">
        <Verify ok={p.email_verified} label="Email" /><Verify ok={p.mobile_verified} label="Mobile" />
        <span className="text-xs text-slate-500 w-full">Mobile verification by SMS will be added in a later phase.</span>
      </Card>
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="profile-identity">
        <div className="flex items-center gap-3"><ScanFace className="h-6 w-6 text-blue-600" /><div><p className="font-semibold text-blue-950">Demo identity information matching</p><p className="text-xs text-slate-500">Compares typed details with a fictional sample card. Not official government ID verification. Changing your name or date of birth resets it.</p><IdentityBadge status={p.identity_status} /></div></div>
        <Button asChild variant="outline" className="h-11"><Link to="/onboarding?step=2" data-testid="profile-run-id-check">Run ID check</Link></Button>
      </Card>
      <Card className="p-5 sm:p-6"><h2 className="font-bold text-blue-950 mb-4">Personal information</h2><ProfileForm profile={p} onSaved={refresh} submitLabel="Save changes" /></Card>
      <div className="grid sm:grid-cols-2 gap-3">
        <Button asChild variant="outline" className="h-12"><Link to="/citizen/sos/settings" data-testid="profile-sos-link"><Siren className="h-4 w-4 mr-2" />SOS preferences</Link></Button>
        <Button asChild variant="outline" className="h-12"><Link to="/citizen/guardians" data-testid="profile-guardians-link"><Users className="h-4 w-4 mr-2" />My guardians</Link></Button>
      </div>
      <Card className="p-5 text-sm text-slate-600"><p className="font-semibold text-blue-950 mb-1">Privacy</p>Your reports are visible only to you, the assigned demo station and authorised administrators. <Link to="/privacy" className="text-blue-600 font-semibold" data-testid="profile-privacy-link">Privacy notice</Link></Card>
      <Button variant="outline" className="h-12 w-full text-red-600" onClick={() => signOut({ redirectUrl: "/" })} data-testid="profile-signout"><LogOut className="h-4 w-4 mr-2" />Sign out</Button>
    </div>
  );
}

export function Guardians() {
  return (
    <div className="max-w-3xl" data-testid="guardians-page">
      <PageTitle title="My trusted guardians" subtitle="When you start an SOS, guardians with an email address get a private, expiring tracking link (if email delivery is configured)." />
      <GuardianManager />
    </div>
  );
}

export function SosSettings() {
  const { me, refresh } = useMe();
  return (
    <div className="max-w-3xl space-y-6" data-testid="sos-settings-page">
      <PageTitle title="SOS settings" subtitle="Choose how Emergency SOS behaves. Changes apply to your next SOS." />
      <Card className="p-5 sm:p-6"><EmergencyPrefsForm profile={me.profile} onSaved={refresh} /></Card>
      <SosPinForm hasPin={!!me.profile.has_sos_pin} onSaved={refresh} />
      <div><h2 className="text-base md:text-lg font-bold text-blue-950 mb-3">Trusted guardians</h2><GuardianManager /></div>
    </div>
  );
}
