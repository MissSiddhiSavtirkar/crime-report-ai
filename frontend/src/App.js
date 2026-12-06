import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Mic, ShieldCheck, Archive } from "lucide-react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { Toaster } from "@/components/ui/sonner";
import { Protected, RoleGate, RoleRedirect } from "@/context/MeContext";
import Landing from "@/pages/Landing";
import AuthPage from "@/pages/AuthPage";
import Privacy from "@/pages/Privacy";
import EmergencyHelp, { EmergencyHelpInApp } from "@/pages/EmergencyHelp";
import Onboarding from "@/pages/Onboarding";
import PlannedPage from "@/pages/PlannedPage";
import CitizenShell from "@/components/CitizenShell";
import StaffShell from "@/components/StaffShell";
import Dashboard from "@/pages/citizen/Dashboard";
import ReportForm from "@/pages/citizen/ReportForm";
import MyReports from "@/pages/citizen/MyReports";
import ReportDetail from "@/pages/citizen/ReportDetail";
import { Profile, Guardians, SosSettings } from "@/pages/citizen/Account";
import PoliceDashboard from "@/pages/police/PoliceDashboard";
import PoliceReportDetail from "@/pages/police/PoliceReportDetail";
import AdminPage from "@/pages/admin/AdminPage";

const GuardianAi = () => (
  <PlannedPage title="Guardian AI" icon={Mic} tone="indigo" phase={3} intro="Talk to Guardian AI — Just speak. I'll help you. A real-time, multilingual voice assistant is coming in Phase 3."
    points={["Natural voice-to-voice conversation in your language", "Helps you prepare a crime report by asking simple questions", "Reads the report back and submits only with your explicit permission", "Connects with SOS and Cyber Shield features"]} />
);
const CyberShield = () => (
  <PlannedPage title="Cyber Shield" icon={ShieldCheck} tone="emerald" phase={4} intro="Check suspicious links, UPI IDs, QR codes, messages and files before you trust them."
    points={["URL reputation checks", "UPI and QR code decoding", "Scam message and screenshot analysis", "Turn a scan result into a cyber fraud report"]} />
);
const Evidence = () => (
  <PlannedPage title="Evidence Vault" icon={Archive} phase={2} intro="A private, secure place for evidence linked to your reports and SOS sessions."
    points={["Upload photos and documents to a report", "Consent-based SOS audio preserved securely", "Only you and the assigned station can access it"]} />
);

function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <Toaster position="top-center" richColors />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/help" element={<EmergencyHelp />} />
          <Route path="/sign-in/*" element={<AuthPage variant="citizen" />} />
          <Route path="/sign-up/*" element={<AuthPage variant="signup" />} />
          <Route path="/police/login/*" element={<AuthPage variant="police" />} />
          <Route path="/admin/login/*" element={<AuthPage variant="admin" />} />
          <Route element={<Protected />}>
            <Route path="/app" element={<RoleRedirect />} />
            <Route path="/onboarding" element={<RoleGate role="citizen" needProfile={false}><Onboarding /></RoleGate>} />
            <Route element={<RoleGate role="citizen"><CitizenShell /></RoleGate>}>
              <Route path="/citizen" element={<Dashboard />} />
              <Route path="/citizen/report/new" element={<ReportForm />} />
              <Route path="/citizen/reports" element={<MyReports />} />
              <Route path="/citizen/reports/:id" element={<ReportDetail />} />
              <Route path="/citizen/guardians" element={<Guardians />} />
              <Route path="/citizen/profile" element={<Profile />} />
              <Route path="/citizen/sos" element={<SosSettings />} />
              <Route path="/citizen/help" element={<EmergencyHelpInApp />} />
              <Route path="/citizen/guardian-ai" element={<GuardianAi />} />
              <Route path="/citizen/cyber-shield" element={<CyberShield />} />
              <Route path="/citizen/evidence" element={<Evidence />} />
            </Route>
            <Route element={<RoleGate role="police"><StaffShell /></RoleGate>}>
              <Route path="/police" element={<PoliceDashboard />} />
              <Route path="/police/reports/:id" element={<PoliceReportDetail />} />
            </Route>
            <Route element={<RoleGate role="admin"><StaffShell /></RoleGate>}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Landing />} />
        </Routes>
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}

export default App;
