import { Input } from "@/components/ui/input";

export const MOBILE_IN_RE = /^[6-9][0-9]{9}$/;
export const MOBILE_IN_MSG = "Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const validMobile = (v) => MOBILE_IN_RE.test((v || "").trim());
export const hasLetters = (v, n = 2) => [...(v || "")].filter((ch) => /\p{L}/u.test(ch)).length >= n;

export function MobileInput({ id, value, onChange, testid, invalid }) {
  return (
    <div className="flex">
      <span className="inline-flex items-center px-3 rounded-l-md border border-r-0 bg-slate-50 text-slate-600 text-base select-none" aria-hidden="true">+91</span>
      <Input id={id} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} placeholder="9876543210" aria-invalid={invalid || undefined}
        className="h-11 text-base rounded-l-none" value={value} onChange={onChange} data-testid={testid} />
    </div>
  );
}
