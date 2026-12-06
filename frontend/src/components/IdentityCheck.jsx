import { useRef, useState } from "react";
import Tesseract from "tesseract.js";
import { toast } from "sonner";
import { Download, Upload, Loader2, CheckCircle2, XCircle, ScanText, RotateCcw, UserCog, Hand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, IdentityBadge } from "@/components/common";
import { makeSampleCard, downloadDataUrl, parseIdText, SAMPLE_PERSON } from "@/lib/idcard";
import { useApi, errMsg } from "@/lib/api";

const ResultRow = ({ label, registered, extracted, ok, testid }) => (
  <div className="flex items-start gap-3 py-3 border-b last:border-0" data-testid={testid}>
    {ok ? <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" /> : <XCircle className="h-6 w-6 text-red-600 shrink-0" />}
    <div className="min-w-0">
      <p className="font-semibold text-blue-950">{label}: {ok ? "Matches" : "Does not match"}</p>
      <p className="text-sm text-slate-600 break-words">Registered: <b>{registered}</b> · Read from card: <b>{extracted || "not found"}</b></p>
    </div>
  </div>
);

function SampleDownloads({ profile }) {
  return (
    <Card className="p-5">
      <p className="font-semibold text-blue-950 mb-1">1. Get a fictional sample card</p>
      <p className="text-sm text-slate-500 mb-4">Never upload a real Aadhaar, PAN or government ID. Use one of these synthetic demo cards.</p>
      <div className="flex flex-col sm:flex-row gap-3">
        <Button variant="outline" className="h-11" data-testid="download-my-sample"
          onClick={() => downloadDataUrl(makeSampleCard({ name: profile.full_name, dob: profile.dob }), "demo-id-my-details.png")}>
          <Download className="h-4 w-4 mr-2" />Sample with my details
        </Button>
        <Button variant="outline" className="h-11" data-testid="download-generic-sample"
          onClick={() => downloadDataUrl(makeSampleCard(SAMPLE_PERSON), "demo-id-asha-demo-kumar.png")}>
          <Download className="h-4 w-4 mr-2" />Generic sample (mismatch test)
        </Button>
      </div>
    </Card>
  );
}

export const IdentityCheck = ({ profile, onStatus, onEditDetails }) => {
  const api = useApi();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(profile.identity_result ? { identity_status: profile.identity_status, result: profile.identity_result } : null);
  const [status, setStatus] = useState(profile.identity_status);

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return toast.error("Please choose a PNG, JPG or WEBP image");
    if (f.size > 5 * 1024 * 1024) return toast.error("Image must be smaller than 5 MB");
    setFile(f);
  };

  const run = async () => {
    setBusy(true);
    setProgress(0);
    try {
      const { data } = await Tesseract.recognize(file, "eng", {
        logger: (m) => m.status === "recognizing text" && setProgress(Math.round(m.progress * 100)),
      });
      const ext = parseIdText(data.text || "");
      const { data: r } = await api.post("/citizen/identity-check", { extracted_name: ext.name, extracted_dob: ext.dob });
      setRes(r);
      setStatus(r.identity_status);
      onStatus?.(r.identity_status);
    } catch (e) {
      toast.error(e?.response ? errMsg(e) : "Could not read the image. Try a clearer picture.");
    } finally {
      setFile(null);
      setBusy(false);
    }
  };

  const review = async () => {
    try {
      const { data } = await api.post("/citizen/identity-review");
      setStatus(data.identity_status);
      onStatus?.(data.identity_status);
      toast.success("Manual review requested");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div className="space-y-4" data-testid="identity-check">
      <div className="flex items-center gap-2 text-sm">Current status: <IdentityBadge status={status} /></div>
      <SampleDownloads profile={profile} />
      <Card className="p-5">
        <p className="font-semibold text-blue-950 mb-1">2. Upload the sample card</p>
        <p className="text-sm text-slate-500 mb-4">Text is read on your device. The image is not uploaded or stored — only the match result is saved.</p>
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} data-testid="id-file-input" />
        <div className="flex flex-col sm:flex-row gap-3">
          <Button variant="outline" className="h-11" onClick={() => inputRef.current?.click()} disabled={busy} data-testid="id-choose-file">
            <Upload className="h-4 w-4 mr-2" />{file ? file.name.slice(0, 28) : "Choose image"}
          </Button>
          <Button className="h-11 bg-blue-600 hover:bg-blue-700" disabled={!file || busy} onClick={run} data-testid="id-run-ocr">
            {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ScanText className="h-4 w-4 mr-2" />}Read & compare
          </Button>
        </div>
        {busy && <div className="mt-4"><Progress value={progress} /><p className="text-xs text-slate-500 mt-1">Reading text… {progress}%</p></div>}
      </Card>
      {res && (
        <Card className="p-5" data-testid="id-results">
          <p className="font-semibold text-blue-950 mb-2">Comparison result</p>
          <p className="text-xs text-slate-500 mb-2">Demo identity information matching only — this is not official government identity authentication.</p>
          <ResultRow label="Full name" testid="id-result-name" registered={res.result.registered_name} extracted={res.result.extracted_name} ok={res.result.name_match} />
          <ResultRow label="Date of birth" testid="id-result-dob" registered={res.result.registered_dob} extracted={res.result.extracted_dob} ok={res.result.dob_match} />
          <p className="text-xs text-slate-500 mt-3">This demo only compares text. It does not prove a document is genuine or belongs to you, and it is not government verification.</p>
          {res.identity_status === "mismatched" && status !== "manual_review" && (
            <div className="flex flex-col sm:flex-row gap-3 mt-4" data-testid="id-mismatch-actions">
              <Button variant="outline" className="h-11" onClick={onEditDetails} data-testid="id-edit-details"><UserCog className="h-4 w-4 mr-2" />Correct my details</Button>
              <Button variant="outline" className="h-11" onClick={() => inputRef.current?.click()} data-testid="id-retry"><RotateCcw className="h-4 w-4 mr-2" />Retry with another image</Button>
              <Button variant="outline" className="h-11" onClick={review} data-testid="id-request-review"><Hand className="h-4 w-4 mr-2" />Request manual review</Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
