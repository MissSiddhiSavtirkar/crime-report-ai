import { useState } from "react";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect, Pill } from "@/components/common";
import { LANGUAGES } from "@/lib/constants";
import { useApi, errMsg } from "@/lib/api";
import { MobileInput, validMobile, MOBILE_IN_MSG, hasLetters } from "@/components/MobileInput";

const today = () => new Date().toISOString().slice(0, 10);

function validate(f) {
  const e = {};
  if (!/^[\p{L}][\p{L}\p{M} .'-]{1,99}$/u.test(f.full_name.trim()) || !hasLetters(f.full_name)) e.full_name = "Enter your full name (letters in any language)";
  if (!f.dob || Number.isNaN(Date.parse(f.dob)) || f.dob < "1900-01-01") e.dob = "Enter a valid date of birth";
  else if (f.dob > today()) e.dob = "Date of birth cannot be in the future";
  if (!validMobile(f.mobile)) e.mobile = MOBILE_IN_MSG;
  return e;
}

export const ProfileForm = ({ profile, onSaved, submitLabel = "Save and continue" }) => {
  const api = useApi();
  const { user } = useUser();
  const email = user?.primaryEmailAddress;
  const verified = email?.verification?.status === "verified";
  const [f, setF] = useState({ full_name: profile?.full_name || user?.fullName || "", dob: profile?.dob || "", mobile: profile?.mobile || "", language: profile?.language || "English" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const { data } = await api.put("/citizen/profile", { ...f, full_name: f.full_name.trim(), mobile: f.mobile.trim() });
      toast.success("Personal information saved");
      onSaved?.(data);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" data-testid="profile-form" noValidate>
      <Field label="Full name (as on your ID card) *" htmlFor="full_name" error={errors.full_name}>
        <Input id="full_name" className="h-11 text-base" value={f.full_name} onChange={set("full_name")} data-testid="profile-full-name" />
      </Field>
      <div className="grid sm:grid-cols-2 gap-5">
        <Field label="Date of birth *" htmlFor="dob" error={errors.dob}>
          <Input id="dob" type="date" max={today()} className="h-11 text-base" value={f.dob} onChange={set("dob")} data-testid="profile-dob" />
        </Field>
        <Field label="Mobile number *" htmlFor="mobile" error={errors.mobile}>
          <MobileInput id="mobile" value={f.mobile} onChange={set("mobile")} testid="profile-mobile" invalid={!!errors.mobile} />
        </Field>
      </div>
      <div className="grid sm:grid-cols-2 gap-5">
        <Field label="Email address" htmlFor="email" hint="Set when you created your account">
          <div className="flex items-center gap-2 h-11 px-3 rounded-lg border bg-slate-50 text-sm min-w-0" data-testid="profile-email">
            <span className="truncate">{email?.emailAddress}</span>
            {verified ? <Pill className="bg-emerald-50 text-emerald-700 shrink-0"><CheckCircle2 className="h-3 w-3" />Verified</Pill>
              : <Pill className="bg-amber-50 text-amber-700 shrink-0"><AlertCircle className="h-3 w-3" />Unverified</Pill>}
          </div>
        </Field>
        <Field label="Preferred language" htmlFor="language">
          <NativeSelect id="language" value={f.language} onChange={set("language")} data-testid="profile-language">
            {LANGUAGES.map((l) => <option key={l}>{l}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <p className="text-xs text-slate-500">Your password was set securely during account creation. Mobile numbers stay marked “Unverified” until SMS verification is added in a later phase.</p>
      <Button type="submit" disabled={busy} className="h-12 px-6 text-base bg-blue-600 hover:bg-blue-700" data-testid="profile-submit">
        {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{submitLabel}
      </Button>
    </form>
  );
};
