import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, NativeSelect, IdentityBadge, Empty, Pill } from "@/components/common";
import { DetailRow } from "@/pages/citizen/ReportDetail";
import { useApi, errMsg, fmtDate } from "@/lib/api";

function CitizenDialog({ uid, onClose, onChanged }) {
  const api = useApi();
  const [c, setC] = useState(null);
  const load = useCallback(() => api.get(`/admin/citizens/${uid}`).then(({ data }) => setC(data)).catch((e) => toast.error(errMsg(e))), [api, uid]);
  useEffect(() => { if (uid) { setC(null); load(); } }, [uid, load]);
  const decide = async (decision) => {
    try { await api.post(`/admin/citizens/${uid}/identity-review`, { decision }); toast.success("Review decision saved"); load(); onChanged(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const r = c?.identity_result;
  return (
    <Dialog open={!!uid} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" data-testid="citizen-dialog">
        <DialogHeader><DialogTitle>{c?.full_name || "Loading…"}</DialogTitle>
          <DialogDescription className="flex items-center gap-1"><Lock className="h-3 w-3" />Sensitive record. This access has been logged.</DialogDescription></DialogHeader>
        {c && <>
          <DetailRow k="Email" v={`${c.email} (${c.email_verified ? "verified" : "unverified"})`} /><DetailRow k="Mobile" v={`${c.mobile} (unverified)`} />
          <DetailRow k="Date of birth" v={c.dob} /><DetailRow k="Language" v={c.language} /><DetailRow k="Reports" v={String(c.report_count)} />
          <div className="pt-2 flex items-center gap-2 text-sm">ID status: <IdentityBadge status={c.identity_status} /></div>
          {r && <p className="text-sm text-slate-600">Last OCR comparison: name {r.name_match ? "matched" : "did not match"} (“{r.extracted_name || "—"}”), DOB {r.dob_match ? "matched" : "did not match"} (“{r.extracted_dob || "—"}”).</p>}
          <p className="text-xs text-slate-500">Manual review confirms only that the details look consistent. It is not government identity verification.</p>
          <div className="flex gap-2">
            <Button variant="outline" className="h-10 text-emerald-700" onClick={() => decide("matched")} data-testid="review-mark-matched">Mark details matched</Button>
            <Button variant="outline" className="h-10 text-red-600" onClick={() => decide("mismatched")} data-testid="review-mark-mismatched">Mark mismatched</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

export default function CitizensTab({ onChanged }) {
  const api = useApi();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api.get("/admin/citizens", { params: { identity_status: filter } }).then(({ data }) => setRows(data)).catch((e) => toast.error(errMsg(e))), [api, filter]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-3" data-testid="admin-citizens">
      <NativeSelect className="sm:max-w-xs" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="citizens-filter">
        <option value="">All ID statuses</option><option value="pending">Pending</option><option value="matched">Details matched</option>
        <option value="mismatched">Details mismatched</option><option value="manual_review">Manual review required</option>
      </NativeSelect>
      <Card className="overflow-hidden"><div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Name", "Email", "Mobile", "ID status", "Joined", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>{rows?.map((c) => (
            <tr key={c.user_id} className="border-t" data-testid="citizen-row">
              <td className="px-4 py-3 font-semibold text-blue-950 whitespace-nowrap">{c.full_name}</td>
              <td className="px-4 py-3">{c.email} {c.email_verified && <Pill className="bg-emerald-50 text-emerald-700 ml-1">verified</Pill>}</td>
              <td className="px-4 py-3 whitespace-nowrap">{c.mobile_masked}</td>
              <td className="px-4 py-3"><IdentityBadge status={c.identity_status} /></td>
              <td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtDate(c.created_at)}</td>
              <td className="px-4 py-3"><Button variant="outline" className="h-9" onClick={() => setOpen(c.user_id)} data-testid="citizen-view"><Eye className="h-4 w-4 mr-1" />View</Button></td>
            </tr>))}</tbody>
        </table></div>
        {rows?.length === 0 && <Empty title="No citizens found" />}
      </Card>
      <CitizenDialog uid={open} onClose={() => setOpen(null)} onChanged={() => { load(); onChanged(); }} />
    </div>
  );
}
