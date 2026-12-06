import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, NativeSelect, StatusBadge, Timeline, Empty, Field } from "@/components/common";
import { ReportFacts } from "@/pages/citizen/ReportDetail";
import { useApi, errMsg, fmtDate } from "@/lib/api";

function ReportDialog({ rid, stations, onClose, onChanged }) {
  const api = useApi();
  const [r, setR] = useState(null);
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/admin/reports/${rid}`).then(({ data }) => setR(data)).catch((e) => toast.error(errMsg(e))), [api, rid]);
  useEffect(() => { if (rid) { setR(null); setTo(""); setReason(""); load(); } }, [rid, load]);
  const transfer = async () => {
    setBusy(true);
    try { await api.post(`/admin/reports/${rid}/transfer`, { station_id: to, reason: reason.trim() || null }); toast.success("Report transferred"); load(); onChanged(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!rid} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="admin-report-dialog">
        <DialogHeader><DialogTitle>{r ? `${r.reference} · ${r.title}` : "Loading…"}</DialogTitle>
          <DialogDescription>Complainant identity is hidden here; only the assigned station sees contact details.</DialogDescription></DialogHeader>
        {r && <>
          <div className="flex flex-wrap items-center gap-2 text-sm"><StatusBadge status={r.status} /><span className="text-slate-600" data-testid="admin-report-station">{r.station_name || "Unassigned — review queue"}</span></div>
          <ReportFacts r={r} />
          <Card className="p-4 space-y-3 bg-slate-50">
            <p className="font-semibold text-blue-950">Assign / transfer to station</p>
            <NativeSelect value={to} onChange={(e) => setTo(e.target.value)} data-testid="transfer-station-select">
              <option value="">Choose an active station</option>
              {stations.filter((s) => s.status === "active" && s.id !== r.station_id).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.district})</option>)}
            </NativeSelect>
            <Field label="Reason (internal, optional)" htmlFor="t_reason"><Input id="t_reason" className="h-11" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="transfer-reason" /></Field>
            <Button className="h-11 bg-blue-600 hover:bg-blue-700" disabled={!to || busy} onClick={transfer} data-testid="transfer-submit">{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ArrowRightLeft className="h-4 w-4 mr-2" />}Transfer</Button>
          </Card>
          <div><p className="font-semibold text-blue-950 mb-4">History</p><Timeline updates={r.updates} showVisibility /></div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

export default function ReportsTab({ filter, setFilter, onChanged }) {
  const api = useApi();
  const [rows, setRows] = useState(null);
  const [stations, setStations] = useState([]);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    const params = filter === "unassigned" ? { unassigned: true } : filter ? { station_id: filter } : {};
    try {
      const [r, s] = await Promise.all([api.get("/admin/reports", { params }), api.get("/admin/stations")]);
      setRows(r.data); setStations(s.data);
    } catch (e) { toast.error(errMsg(e)); }
  }, [api, filter]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-3" data-testid="admin-reports">
      <NativeSelect className="sm:max-w-sm" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="admin-reports-filter">
        <option value="">All reports</option><option value="unassigned">Unassigned review queue</option>
        {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </NativeSelect>
      <Card className="overflow-hidden"><div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Reference", "Title", "District", "Station", "Status", "Submitted"].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>{rows?.map((r) => (
            <tr key={r.id} tabIndex={0} role="button" className="border-t hover:bg-blue-50/40 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600" onClick={() => setOpen(r.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(r.id); } }} aria-label={`Open report ${r.reference}`} data-testid="admin-report-row">
              <td className="px-4 py-3 font-bold text-blue-600 whitespace-nowrap">{r.reference}</td>
              <td className="px-4 py-3 max-w-xs truncate">{r.title}</td><td className="px-4 py-3 whitespace-nowrap">{r.district}</td>
              <td className="px-4 py-3 whitespace-nowrap">{r.station_name || <span className="text-amber-700 font-semibold">Unassigned</span>}</td>
              <td className="px-4 py-3"><StatusBadge status={r.status} /></td><td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtDate(r.created_at)}</td>
            </tr>))}</tbody>
        </table></div>
        {rows?.length === 0 && <Empty title="No reports here" />}
      </Card>
      <ReportDialog rid={open} stations={stations} onClose={() => setOpen(null)} onChanged={() => { load(); onChanged(); }} />
    </div>
  );
}
