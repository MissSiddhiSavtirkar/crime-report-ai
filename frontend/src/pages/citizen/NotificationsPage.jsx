import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCheck, Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, PageTitle, Empty, Pill } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";
import { useMe } from "@/context/MeContext";

export default function NotificationsPage() {
  const api = useApi();
  const { refresh } = useMe();
  const [items, setItems] = useState(null);
  const load = useCallback(() => api.get("/notifications").then(({ data }) => setItems(data)).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { load(); }, [load]);
  const readOne = async (id) => { await api.post(`/notifications/${id}/read`); load(); refresh(); };
  const readAll = async () => { await api.post("/notifications/read-all"); load(); refresh(); };
  return (
    <div className="max-w-3xl" data-testid="notifications-page">
      <PageTitle title="Notifications" subtitle="In-app updates on your complaints and emergencies. No SMS or push notifications are sent."
        action={<Button variant="outline" className="h-11" onClick={readAll} data-testid="notifications-read-all"><CheckCheck className="h-4 w-4 mr-2" />Mark all read</Button>} />
      <div className="space-y-2">
        {items?.length === 0 && <Card><Empty icon={Bell} title="No notifications yet" /></Card>}
        {items?.map((n) => (
          <Card key={n.id} className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${n.read ? "" : "border-blue-200 bg-blue-50/40"}`} data-testid="notification-row">
            <Link to={n.link || "#"} className="min-w-0" onClick={() => !n.read && readOne(n.id)}>
              <p className="font-semibold text-blue-950">{n.title} {!n.read && <Pill className="bg-blue-600 text-white ml-1">New</Pill>}</p>
              <p className="text-sm text-slate-600">{n.body}</p><p className="text-xs text-slate-400">{fmtDate(n.created_at)}</p>
            </Link>
            {!n.read && <Button variant="ghost" className="h-9 shrink-0" onClick={() => readOne(n.id)} data-testid="notification-mark-read">Mark read</Button>}
          </Card>
        ))}
      </div>
    </div>
  );
}
