import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useApi, fmtDate } from "@/lib/api";
import { useMe } from "@/context/MeContext";

export const NotificationsBell = () => {
  const api = useApi();
  const { me, refresh } = useMe();
  const [items, setItems] = useState(null);
  const onOpen = async (open) => {
    if (!open) return;
    const { data } = await api.get("/notifications");
    setItems(data);
    if (me.unread_notifications) {
      await api.post("/notifications/read-all");
      refresh();
    }
  };
  return (
    <Popover onOpenChange={onOpen}>
      <PopoverTrigger asChild>
        <button data-testid="notifications-button" aria-label="Notifications"
          className="relative h-11 w-11 grid place-items-center rounded-xl hover:bg-slate-100 transition-colors">
          <Bell className="h-5 w-5 text-blue-950" />
          {me.unread_notifications > 0 && (
            <span data-testid="notifications-count" className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold grid place-items-center">
              {me.unread_notifications}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" data-testid="notifications-panel">
        <div className="px-4 py-3 border-b font-semibold text-blue-950">Notifications</div>
        <div className="max-h-80 overflow-y-auto">
          {items === null && <p className="p-4 text-sm text-slate-500">Loading…</p>}
          {items?.length === 0 && <p className="p-4 text-sm text-slate-500">No notifications yet.</p>}
          {items?.map((n) => (
            <Link key={n.id} to={n.link || "#"} className="block px-4 py-3 border-b last:border-0 hover:bg-slate-50" data-testid="notification-item">
              <p className="text-sm font-semibold text-blue-950">{n.title}</p>
              <p className="text-sm text-slate-600">{n.body}</p>
              <p className="text-xs text-slate-400 mt-1">{fmtDate(n.created_at)}</p>
            </Link>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
