import { useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { Card } from "@/components/common";
import { ProfileForm } from "@/components/ProfileForm";
import { IdentityCheck } from "@/components/IdentityCheck";
import { EmergencyPrefsForm } from "@/components/EmergencyPrefsForm";
import { GuardianManager } from "@/components/GuardianManager";
import { useMe } from "@/context/MeContext";

const STEPS = ["Personal information", "ID matching", "Emergency preferences"];

const Stepper = ({ step }) => (
  <ol className="flex items-center gap-2 mb-8" data-testid="onboarding-stepper">
    {STEPS.map((s, i) => (
      <li key={s} className="flex items-center gap-2 flex-1 min-w-0">
        <span className={`h-9 w-9 shrink-0 rounded-full grid place-items-center text-sm font-bold ${i + 1 < step ? "bg-emerald-600 text-white" : i + 1 === step ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"}`}>
          {i + 1 < step ? <Check className="h-4 w-4" /> : i + 1}
        </span>
        <span className={`text-sm font-semibold truncate hidden sm:block ${i + 1 === step ? "text-blue-950" : "text-slate-500"}`}>{s}</span>
        {i < 2 && <span className="h-0.5 flex-1 bg-slate-200 hidden sm:block" />}
      </li>
    ))}
  </ol>
);

export default function Onboarding() {
  const { me, refresh } = useMe();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const initial = !me.profile ? 1 : Number(params.get("step")) || (me.profile.identity_status === "pending" ? 2 : 3);
  const [step, setStep] = useState(initial);
  const profile = me.profile;

  const afterProfile = async () => { await refresh(); setStep(2); };
  const finish = async () => { await refresh(); nav("/citizen"); };

  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden" data-testid="onboarding-page">
      <header className="bg-white border-b"><div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between"><Logo /><UserButton /></div></header>
      <main className="max-w-3xl mx-auto px-4 py-8">
        <Stepper step={step} />
        <h1 className="text-2xl sm:text-3xl font-bold text-blue-950 mb-1">{STEPS[step - 1]}</h1>
        <p className="text-slate-500 mb-6">Step {step} of 3</p>
        {step === 1 && <Card className="p-5 sm:p-6"><ProfileForm profile={profile} onSaved={afterProfile} /></Card>}
        {step === 2 && profile && (
          <>
            <IdentityCheck profile={profile} onStatus={refresh} onEditDetails={() => setStep(1)} />
            <div className="flex flex-col sm:flex-row gap-3 mt-6">
              <Button className="h-12 px-6 bg-blue-600 hover:bg-blue-700" onClick={() => setStep(3)} data-testid="onboarding-next-step3">Continue</Button>
              <Button variant="ghost" className="h-12" onClick={() => setStep(3)} data-testid="onboarding-skip-id">Do this later</Button>
            </div>
          </>
        )}
        {step === 3 && profile && (
          <div className="space-y-6">
            <Card className="p-5 sm:p-6"><EmergencyPrefsForm profile={profile} onSaved={finish} onSkip saveLabel="Save and finish" /></Card>
            <div>
              <h2 className="text-base md:text-lg font-bold text-blue-950 mb-3">Trusted guardians (optional)</h2>
              <GuardianManager />
            </div>
          </div>
        )}
        {step > 1 && <p className="text-sm mt-8"><button className="text-blue-600 font-semibold" onClick={() => setStep(step - 1)} data-testid="onboarding-back">← Back</button>{profile && <Link to="/citizen" className="ml-6 text-slate-500" data-testid="onboarding-go-dashboard">Go to dashboard</Link>}</p>}
      </main>
    </div>
  );
}
