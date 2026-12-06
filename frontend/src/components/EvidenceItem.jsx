import { useState } from "react";
import { toast } from "sonner";
import { Play, Download, FileAudio, FileImage, FileVideo, FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const ICON = { audio: FileAudio, image: FileImage, video: FileVideo };
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function EvidenceItem({ e, actions }) {
  const api = useApi();
  const [url, setUrl] = useState(null);
  const type = e.content_type.split("/")[0];
  const Icon = ICON[type] || FileText;
  const fetchBlob = async (download) => {
    try {
      const { data } = await api.get(`/evidence/${e.id}/file`, { params: { download }, responseType: "blob" });
      const u = URL.createObjectURL(new Blob([data], { type: e.content_type }));
      if (download) { const a = document.createElement("a"); a.href = u; a.download = e.original_filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
      else setUrl(u);
    } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <div className="p-3 rounded-xl border bg-white space-y-2" data-testid="evidence-item">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-3 min-w-0">
          <Icon className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold text-blue-950 truncate">{e.original_filename}</p>
            <p className="text-xs text-slate-500">{e.kind === "sos_audio" ? `SOS audio${e.duration_ms ? ` · ${Math.round(e.duration_ms / 1000)}s` : ""}` : "Uploaded file"} · {kb(e.size)} · {fmtDate(e.recorded_at || e.created_at)} · {e.upload_status === "stored" ? "Stored securely" : e.upload_status}{e.sos_id ? " · linked to an SOS session" : ""}</p>
            <p className="text-[11px] text-slate-400 break-all flex items-center gap-1"><ShieldCheck className="h-3 w-3 shrink-0" />SHA-256 {e.sha256}</p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap">
          {e.upload_status !== "stored" ? <Pill className="bg-red-50 text-red-700">{e.upload_status}</Pill> : <>
            {["audio", "image", "video"].includes(type) && <Button variant="outline" className="h-9" onClick={() => fetchBlob(false)} data-testid="evidence-play"><Play className="h-4 w-4 mr-1" />Open</Button>}
            <Button variant="outline" className="h-9" onClick={() => fetchBlob(true)} data-testid="evidence-download"><Download className="h-4 w-4 mr-1" />Download</Button>
          </>}
          {actions}
        </div>
      </div>
      {url && type === "audio" && <audio controls preload="metadata" src={url} className="w-full" data-testid="evidence-audio" onError={() => toast.error("This browser can't play this recording format. Use Download and open it in a media player.")} />}
      {url && type === "video" && <video controls src={url} className="w-full max-h-80 rounded-lg" />}
      {url && type === "image" && <img src={url} alt={e.original_filename} className="max-h-80 rounded-lg" />}
    </div>
  );
}

export function EvidenceList({ items, empty = "No evidence yet." }) {
  if (!items?.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return <div className="space-y-2">{items.map((e) => <EvidenceItem key={e.id} e={e} />)}</div>;
}
