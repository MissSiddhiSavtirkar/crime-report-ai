import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Card, HelplineCards } from "@/components/common";

const SECTIONS = [
  ["What we collect", "Account email, name, date of birth, mobile number, preferred language, the reports you submit, your trusted guardian contacts and your emergency preferences."],
  ["Identity matching demo", "Text on a fictional sample ID card is read on your own device using local OCR. Only the comparison result (match / mismatch) is saved. The image is never uploaded or stored. This is not government identity verification. Do not use real Aadhaar, PAN or other government IDs."],
  ["Who can see your reports", "Only you, the police station your report is routed to, and authorised administrators for routing and transfer. Other citizens and the public can never see your reports or identity. There is no public map and no anonymous reporting."],
  ["Administrator access", "Administrators can view citizen records only for necessary functions such as identity review. Every such access is recorded in an audit log."],
  ["Drafts", "Unsubmitted report drafts are private and are deleted automatically 24 hours after creation."],
  ["Emergency SOS, location and recordings", "Location is shared only while an SOS you start is active, and only if you allow it. Audio is recorded only during an active SOS, only if you opted in and your browser grants microphone permission. Recordings and location history are kept in your private Evidence Vault and are visible only to you and the demo station assigned to that emergency. Guardian tracking links show only emergency status and location, expire automatically and stop working when the SOS ends."],
  ["Prototype status", "This is an independent hackathon prototype, not an official government or police service. Reports here are not FIRs and do not dispatch police."],
];

export default function Privacy() {
  return (
    <div className="min-h-screen bg-[#F5F7FB] overflow-x-hidden" data-testid="privacy-page">
      <header className="bg-white border-b"><div className="max-w-3xl mx-auto px-4 h-16 flex items-center"><Link to="/"><Logo /></Link></div></header>
      <main className="max-w-3xl mx-auto px-4 py-10 space-y-4">
        <h1 className="text-3xl font-bold text-blue-950">Privacy notice</h1>
        {SECTIONS.map(([t, d]) => (
          <Card key={t} className="p-5"><h2 className="font-bold text-blue-950 mb-1">{t}</h2><p className="text-slate-600">{d}</p></Card>
        ))}
        <HelplineCards dense />
      </main>
    </div>
  );
}
