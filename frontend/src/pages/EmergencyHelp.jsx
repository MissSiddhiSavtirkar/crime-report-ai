import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Card, HelplineCards } from "@/components/common";

const Content = () => (
  <div className="max-w-3xl space-y-4" data-testid="emergency-help">
    <div className="flex items-center gap-3"><ShieldAlert className="h-8 w-8 text-red-600" /><h1 className="text-2xl sm:text-3xl font-bold text-blue-950">Emergency help</h1></div>
    <p className="text-slate-600">If you or someone else is in immediate danger, call the official helpline now. These numbers work without login or identity checks.</p>
    <HelplineCards />
    <Card className="p-5">
      <p className="font-semibold text-blue-950 mb-2">While you wait</p>
      <ul className="list-disc pl-5 space-y-1 text-slate-600">
        <li>Move to a safe, public place if you can.</li>
        <li>Share your exact location with the call operator.</li>
        <li>For online fraud, call 1930 quickly — fast reporting improves the chance of stopping a transfer.</li>
      </ul>
    </Card>
    <p className="text-xs text-slate-500">CrimeReport-AI is a prototype and does not dispatch police. In-app SOS arrives in Phase 2.</p>
  </div>
);

export const EmergencyHelpInApp = Content;

export default function EmergencyHelp() {
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden">
      <header className="bg-white border-b"><div className="max-w-3xl mx-auto px-4 h-16 flex items-center"><Link to="/"><Logo /></Link></div></header>
      <main className="max-w-3xl mx-auto px-4 py-10"><Content /></main>
    </div>
  );
}
