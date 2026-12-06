import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, NativeSelect, Empty, Pill } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";
import { useMe } from "@/context/MeContext";

const LABELS = { from: "From", to: "To", station_id: "Station", routing: "Routing", mode: "Mode", method: "Triggered by", decision: "Decision", email: "Email", attempt: "Attempt", agent: "Result" };
const describe = (d) => Object.entries(d || {}).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${LABELS[k] || k.replace(/_/g, " ")}: ${typeof v === "string" && v.length > 20 && /^[0-9a-f-]{20,}$/.test(v) ? v.slice(0, 8) : String(v)}`).join(" · ");

export function AuditTab() {
  const api = useApi();
  const [rows, setRows] = useState(null);
  const [ev, setEv] = useState([]);
  useEffect(() => {
    api.get("/admin/audit-logs").then(({ data }) => setRows(data)).catch((e) => toast.error(errMsg(e)));
    api.get("/admin/evidence-access-logs").then(({ data }) => setEv(data)).catch(() => {});
  }, [api]);
  return (
    <div className="space-y-4">
    <Card className="p-4" data-testid="admin-evidence-logs">
      <p className="font-bold text-blue-950 mb-2">Evidence access log</p>
      {ev.length === 0 ? <p className="text-sm text-slate-500">No evidence has been opened yet.</p> : (
        <ul className="text-sm space-y-1 max-h-60 overflow-y-auto">{ev.map((l) => <li key={l.id}><span className="text-slate-500">{fmtDate(l.created_at)}</span> — {l.actor_role} {l.actor_email} {l.action} evidence {l.evidence_id.slice(0, 8)}</li>)}</ul>)}
    </Card>
    <Card className="overflow-hidden" data-testid="admin-audit"><div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Time", "Action", "Target", "Actor", "Details"].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{rows?.map((a) => (
          <tr key={a.id} className="border-t align-top" data-testid="audit-row">
            <td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtDate(a.created_at)}</td>
            <td className="px-4 py-3 font-semibold text-blue-950 whitespace-nowrap">{a.action.replace(/_/g, " ")}</td>
            <td className="px-4 py-3 whitespace-nowrap">{a.target}</td>
            <td className="px-4 py-3 whitespace-nowrap">{a.actor_role}{a.actor_email ? ` · ${a.actor_email}` : ""}</td>
            <td className="px-4 py-3 text-xs text-slate-500 break-words">{describe(a.details)}</td>
          </tr>))}</tbody>
      </table></div>
      {rows?.length === 0 && <Empty title="No audit events yet" />}
    </Card>
    </div>
  );
}

export function UsersTab() {
  const api = useApi();
  const { me } = useMe();
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get("/admin/users").then(({ data }) => setData(data)).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { load(); }, [load]);
  const change = async (uid, role) => {
    try { await api.patch(`/admin/users/${uid}/role`, { role }); toast.success("Role updated"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Card className="overflow-hidden" data-testid="admin-users"><div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-500"><tr>{["Email", "Role", "Joined"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{data?.users.map((u) => (
          <tr key={u.user_id} className="border-t" data-testid="user-row">
            <td className="px-4 py-3 break-all">{u.email || u.user_id}{u.user_id === me.user_id && <Pill className="bg-blue-50 text-blue-700 ml-2">you</Pill>}</td>
            <td className="px-4 py-3">{u.role === "police" ? <Pill className="bg-slate-100 text-slate-700">police (managed in Stations)</Pill> : (
              <NativeSelect className="h-9 w-36" value={u.role} onChange={(e) => change(u.user_id, e.target.value)} data-testid="user-role-select">
                {data.roles.map((r) => <option key={r} value={r}>{r}</option>)}
              </NativeSelect>)}</td>
            <td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtDate(u.created_at)}</td>
          </tr>))}</tbody>
      </table></div>
    </Card>
  );
}
