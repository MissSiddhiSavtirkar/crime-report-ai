import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/react";
import { Building2, ShieldCheck, UserRound, Lock } from "lucide-react";
import { Logo } from "@/components/Logo";
import { HelplineCards } from "@/components/common";

const VARIANTS = {
  citizen: { icon: UserRound, title: "Citizen login", text: "Sign in to report incidents and track your complaints." },
  signup: { icon: UserRound, title: "Create your citizen account", text: "Step 1: set your email and password. Next, you'll add your details, run the demo ID check and set emergency preferences." },
  police: { icon: Building2, title: "Police station login", text: "For station accounts created by the administrator. Public sign-up is not available for police accounts." },
  admin: { icon: Lock, title: "Restricted administrator login", text: "Authorised administrators only. Admin rights are assigned on the server to verified emails." },
};

function Panel({ v }) {
  const V = VARIANTS[v];
  return (
    <div className="hidden lg:flex flex-col justify-between bg-blue-950 text-white p-10 w-[440px] shrink-0">
      <div className="bg-white rounded-xl p-3 w-fit"><Logo /></div>
      <div>
        <V.icon className="h-10 w-10 text-blue-300 mb-4" />
        <h1 className="text-3xl font-bold">{V.title}</h1>
        <p className="text-blue-200 mt-3">{V.text}</p>
      </div>
      <p className="text-xs text-blue-300 flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Prototype · Not an official government service</p>
    </div>
  );
}

export default function AuthPage({ variant }) {
  const V = VARIANTS[variant];
  const path = { citizen: "/sign-in", signup: "/sign-up", police: "/police/login", admin: "/admin/login" }[variant];
  return (
    <div className="min-h-screen flex bg-[#F5F7FB] overflow-x-hidden" data-testid={`auth-page-${variant}`}>
      <Panel v={variant} />
      <div className="flex-1 flex flex-col items-center px-4 py-8">
        <div className="w-full max-w-md lg:hidden mb-6">
          <Link to="/"><Logo /></Link>
          <h1 className="text-2xl font-bold text-blue-950 mt-6">{V.title}</h1>
          <p className="text-slate-500 text-sm mt-1">{V.text}</p>
        </div>
        <div className="flex-1 flex items-center justify-center">
          {variant === "signup"
            ? <SignUp routing="path" path={path} signInUrl="/sign-in" forceRedirectUrl="/app" />
            : <SignIn routing="path" path={path} signUpUrl="/sign-up" withSignUp={variant === "citizen"} forceRedirectUrl="/app" />}
        </div>
        <div className="w-full max-w-md mt-8">
          <p className="text-xs text-slate-500 mb-2 text-center">Emergency? These helplines work without login.</p>
          <HelplineCards dense />
          <p className="text-center text-sm mt-4"><Link to="/" className="text-blue-600 font-semibold" data-testid="auth-back-home">← Back to home</Link></p>
        </div>
      </div>
    </div>
  );
}
