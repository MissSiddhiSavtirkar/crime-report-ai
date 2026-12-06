import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Building2 } from "lucide-react";
import { Card, StatusBadge, Timeline, Empty } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";
import { EvidenceList } from "@/components/EvidenceItem";

export const DetailRow = ({ k, v }) => (
  <div className="py-2.5 border-b last:border-0 grid sm:grid-cols-[160px_1fr] gap-1"><span className="text-sm text-slate-500">{k}</span><span className="text-blue-950 break-words whitespace-pre-wrap">{v || "—"}</span></div>
);

export const ReportFacts = ({ r }) => (
  <>
    <DetailRow k="Category" v={r.category} /><DetailRow k="Description" v={r.description} />
    <DetailRow k="Incident date / time" v={[r.incident_date, r.incident_time].filter(Boolean).join(" ")} />
    <DetailRow k="Address" v={r.address} /><DetailRow k="District" v={r.district} />
    <DetailRow k="GPS" v={r.latitude != null ? `${r.latitude}, ${r.longitude}` : ""} />
    <DetailRow k="Additional details" v={r.additional_details} /><DetailRow k="Submitted" v={fmtDate(r.created_at)} />
  </>
);

export default function ReportDetail() {
  const { id } = useParams();
  const api = useApi();
  const [r, setR] = useState(null);
  const [ev, setEv] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get(`/reports/${id}`).then(({ data }) => setR(data)).catch((e) => setErr(errMsg(e)));
    api.get(`/reports/${id}/evidence`).then(({ data }) => setEv(data)).catch(() => {});
  }, [api, id]);

  if (err) return <Card><Empty title="Report not available">{err}</Empty></Card>;
  if (!r) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="max-w-4xl space-y-4" data-testid="report-detail-page">
      <Link to="/citizen/reports" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600" data-testid="report-detail-back"><ArrowLeft className="h-4 w-4" />My reports</Link>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
          <div><p className="text-sm font-bold text-blue-600 tracking-wide" data-testid="report-detail-reference">{r.reference}</p><h1 className="text-2xl font-bold text-blue-950">{r.title}</h1></div>
          <div data-testid="report-detail-status"><StatusBadge status={r.status} /></div>
        </div>
        <p className="text-sm text-slate-600 flex items-center gap-2 mb-3" data-testid="report-detail-station"><Building2 className="h-4 w-4" />{r.station_name ? `Handled by ${r.station_name} (demo)` : "Awaiting station assignment by administrator"}</p>
        <ReportFacts r={r} />
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="text-base md:text-lg font-bold text-blue-950 mb-5">Status history & officer remarks</h2>
        <Timeline updates={r.updates} />
      </Card>
      <Card className="p-5 sm:p-6"><h2 className="text-base md:text-lg font-bold text-blue-950 mb-3">Evidence ({ev.length})</h2><EvidenceList items={ev} empty="No evidence attached. Attach files from your Evidence Vault." /></Card>
    </div>
  );
}
