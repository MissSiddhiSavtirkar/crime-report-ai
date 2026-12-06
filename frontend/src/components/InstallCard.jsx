import { useEffect, useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/common";

export function InstallCard() {
  const [prompt, setPrompt] = useState(null);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone;
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setPrompt(e); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (standalone) return null;
  return (
    <Card className="p-5" data-testid="install-card">
      <div className="flex items-center gap-2 mb-2"><Smartphone className="h-5 w-5 text-blue-600" /><p className="font-bold text-blue-950">Install CrimeReport-AI</p></div>
      <ul className="text-sm text-slate-600 space-y-1 list-disc pl-5">
        <li><b>Android (Chrome):</b> tap <i>Install</i> below, or menu ⋮ → <i>Add to Home screen</i>. Then share suspicious links or screenshots straight to Cyber Shield.</li>
        <li><b>iPhone (Safari):</b> tap Share → <i>Add to Home Screen</i>. (iPhone does not support sharing into web apps.)</li>
        <li><b>Desktop (Chrome/Edge):</b> click the install icon in the address bar.</li>
      </ul>
      <p className="text-xs text-slate-500 mt-2">Like any web app, SOS location and recording only work while the app is open on screen — not when it is closed, the phone is locked or switched off.</p>
      {prompt && <Button className="h-11 mt-3 bg-blue-600 hover:bg-blue-700" onClick={() => { prompt.prompt(); setPrompt(null); }} data-testid="install-button"><Download className="h-4 w-4 mr-2" />Install app</Button>}
    </Card>
  );
}
