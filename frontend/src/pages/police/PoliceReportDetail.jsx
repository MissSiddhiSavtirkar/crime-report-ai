import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Lock, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, StatusBadge, Timeline, Empty, NativeSelect, IdentityBadge, Field } from "@/components/common";
import { ReportFacts, DetailRow } from "@/pages/citizen/ReportDetail";
import { EvidenceList } from "@/components/EvidenceItem";
import { STATUSES } from "@/lib/constants";
import { useApi, errMsg } from "@/lib/api";

function UpdateForm({ report, onDone }) {
  const api = useApi();
  const [status, setStatus] = useState(report.status);
  useEffect(() => { setStatus(report.status); }, [report.status]);
  const [remark, setRemark] = useState("");
  const [visibility, setVisibility] = useState("citizen");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (status === report.status && !remark.trim()) return toast.error("Choose a new status or write a remark");
    setBusy(true);
    try {
      if (status !== report.status) await api.post(`/police/reports/${report.id}/status`, { status, expected_status: report.status, remark: remark.trim() || null, visibility });
      else await api.post(`/police/reports/${report.id}/remarks`, { remark: remark.trim(), visibility });
      toast.success("Case updated");
      setRemark("");
      onDone();
    } catch (e) { toast.error(errMsg(e)); onDone(); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5 space-y-4" data-testid="police-update-form">
      <h2 className="font-bold text-blue-950">Update case</h2>
      <Field label="Complaint status" htmlFor="p_status"><NativeSelect id="p_status" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="police-status-select">{STATUSES.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Field>
      <Field label="Officer remark (optional)" htmlFor="p_remark"><Textarea id="p_remark" rows={3} maxLength={2000} value={remark} onChange={(e) => setRemark(e.target.value)} data-testid="police-remark-input" /></Field>
      <Field label="Remark visibility" htmlFor="p_vis"><NativeSelect id="p_vis" value={visibility} onChange={(e) => setVisibility(e.target.value)} data-testid="police-remark-visibility"><option value="citizen">Visible to citizen</option><option value="internal">Internal only</option></NativeSelect></Field>
      <Button className="h-11 w-full bg-blue-600 hover:bg-blue-700" onClick={submit} disabled={busy} data-testid="police-update-submit">{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save update</Button>
    </Card>
  );
}

export default function PoliceReportDetail() {
  const { id } = useParams();
  const api = useApi();
  const [r, setR] = useState(null);
  const [ev, setEv] = useState([]);
  const [err, setErr] = useState("");
  const load = useCallback(() => api.get(`/police/reports/${id}`).then(({ data }) => setR(data)).catch((e) => setErr(errMsg(e))), [api, id]);
  useEffect(() => { load(); api.get(`/police/reports/${id}/evidence`).then(({ data }) => setEv(data)).catch(() => {}); }, [load, api, id]);

  if (err) return <Card><Empty title="Report not available">{err}</Empty></Card>;
  if (!r) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4" data-testid="police-report-detail">
      <Link to="/police" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600" data-testid="police-detail-back"><ArrowLeft className="h-4 w-4" />All reports</Link>
      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-4 items-start">
        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
              <div><p className="text-sm font-bold text-blue-600 tracking-wide" data-testid="police-detail-reference">{r.reference}</p><h1 className="text-2xl font-bold text-blue-950">{r.title}</h1></div>
              <div data-testid="police-detail-status"><StatusBadge status={r.status} /></div>
            </div>
            <ReportFacts r={r} />
          </Card>
          <Card className="p-5 sm:p-6"><h2 className="font-bold text-blue-950 mb-5">Status history</h2><Timeline updates={r.updates} showVisibility /></Card>
          <Card className="p-5 sm:p-6"><h2 className="font-bold text-blue-950 mb-3">Evidence ({ev.length})</h2><EvidenceList items={ev} empty="No evidence attached." /></Card>
        </div>
        <div className="space-y-4">
          <Card className="p-5 border-amber-200" data-testid="police-citizen-info">
            <div className="flex items-center gap-2 mb-2"><UserRound className="h-5 w-5 text-blue-600" /><h2 className="font-bold text-blue-950">Complainant</h2></div>
            <p className="text-xs text-amber-700 flex items-center gap-1 mb-2"><Lock className="h-3 w-3" />Confidential · shown only for this assigned case · access is logged</p>
            <DetailRow k="Name" v={r.citizen.full_name} /><DetailRow k="Mobile" v={r.citizen.mobile} /><DetailRow k="Email" v={r.citizen.email} /><DetailRow k="Language" v={r.citizen.language} />
            <div className="pt-2 text-sm text-slate-500 flex items-center gap-2">Demo ID check: <IdentityBadge status={r.citizen.identity_status} /></div>
          </Card>
          <UpdateForm report={r} onDone={load} />
        </div>
      </div>
    </div>
  );
}
