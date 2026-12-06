import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, RefreshCw, Inbox, Clock, Loader, CheckCircle2, Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, NativeSelect, StatusBadge, Empty } from "@/components/common";
import { CATEGORIES, STATUSES } from "@/lib/constants";
import { useApi, fmtDate } from "@/lib/api";
import { useMe } from "@/context/MeContext";
import { EmergencyPanel, AnalyticsCard, EmergencyHistory } from "@/pages/police/PoliceEmergency";

export function useVisiblePolling(fn, ms = 4000) {
  useEffect(() => {
    fn();
    const t = setInterval(() => { if (document.visibilityState === "visible") fn(); }, ms);
    const onVis = () => { if (document.visibilityState === "visible") fn(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [fn, ms]);
}

const Stat = ({ label, value, icon: Icon, cls, testid }) => (
  <Card className="p-5" data-testid={testid}>
    <div className="flex items-center justify-between"><p className="text-sm font-semibold text-slate-500">{label}</p><span className={`h-10 w-10 rounded-xl grid place-items-center ${cls}`}><Icon className="h-5 w-5" /></span></div>
    <p className="text-4xl font-extrabold text-blue-950 mt-2">{value ?? "–"}</p>
  </Card>
);

export default function PoliceDashboard() {
  const api = useApi();
  const { me } = useMe();
  const [stats, setStats] = useState(null);
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [updated, setUpdated] = useState(null);
  const [ems, setEms] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, r, e, a] = await Promise.all([api.get("/police/stats"), api.get("/police/reports", { params: { q, category, status } }),
        api.get("/police/emergencies"), api.get("/police/analytics")]);
      setStats(s.data);
      setRows(r.data);
      setEms(e.data);
      setAnalytics(a.data);
      setUpdated(new Date());
    } catch { /* keep last data; next poll retries */ }
  }, [api, q, category, status]);
  useVisiblePolling(load);

  return (
    <div className="space-y-6" data-testid="police-dashboard">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div><p className="text-slate-500">Police Command Center</p><h1 className="text-2xl sm:text-3xl font-bold text-blue-950">{me.station.name}</h1>
          <p className="text-sm text-slate-500">{me.station.district}, {me.station.state} · Fictional demo station</p></div>
        <p className="text-xs text-slate-500 flex items-center gap-1" data-testid="police-last-updated"><RefreshCw className="h-3 w-3" />Auto-refresh every 4s · {updated ? updated.toLocaleTimeString() : "loading"}</p>
      </div>
      <EmergencyPanel rows={ems} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Total assigned" value={stats?.total} icon={Inbox} cls="bg-blue-50 text-blue-600" testid="stat-total" />
        <Stat label="Pending" value={stats?.pending} icon={Clock} cls="bg-amber-50 text-amber-600" testid="stat-pending" />
        <Stat label="In progress" value={stats?.in_progress} icon={Loader} cls="bg-indigo-50 text-indigo-600" testid="stat-in-progress" />
        <Stat label="Resolved / closed" value={stats?.resolved} icon={CheckCircle2} cls="bg-emerald-50 text-emerald-600" testid="stat-resolved" />
      </div>
      <Card className="p-4 grid md:grid-cols-[1fr_220px_220px] gap-3">
        <div className="relative"><Search className="h-4 w-4 absolute left-3 top-3.5 text-slate-400" /><Input className="h-11 pl-9" placeholder="Search reference, title, district…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="police-search" /></div>
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} data-testid="police-filter-category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} data-testid="police-filter-status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</NativeSelect>
      </Card>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="police-reports-table">
            <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Reference", "Title", "Category", "District", "Status", "Received"].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {rows?.map((r) => (
                <tr key={r.id} className="border-t hover:bg-blue-50/40" data-testid="police-report-row">
                  <td className="px-4 py-3 font-bold text-blue-600 whitespace-nowrap"><Link to={`/police/reports/${r.id}`} data-testid={`police-open-${r.reference}`}>{r.reference}</Link></td>
                  <td className="px-4 py-3 text-blue-950 max-w-xs truncate">{r.title}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{r.category}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{r.district}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtDate(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows?.length === 0 && <Empty title="No reports match">New reports routed to your station appear here automatically.</Empty>}
      </Card>
      <AnalyticsCard a={analytics} />
      <EmergencyHistory />
      <p className="text-xs text-slate-500 flex items-center gap-1"><Info className="h-3 w-3" />Response actions are recorded demonstration steps. This prototype is not connected to real police systems.</p>
    </div>
  );
}
