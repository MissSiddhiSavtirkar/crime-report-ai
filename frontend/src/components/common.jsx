import { Phone, Clock, CheckCircle2, ArrowRightLeft, MessageSquare, Send, Inbox, Lock } from "lucide-react";
import { STATUS_CLS, ID_STATUS, HELPLINES } from "@/lib/constants";
import { fmtDate } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Pill = ({ className = "", children, ...p }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`} {...p}>{children}</span>
);

export const PlannedBadge = ({ phase }) => (
  <Pill className="bg-slate-100 text-slate-600 border border-slate-200" data-testid="planned-badge">
    <Clock className="h-3 w-3" /> Planned{phase ? ` · Phase ${phase}` : ""}
  </Pill>
);

export const LiveBadge = () => (
  <Pill className="bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Available now</Pill>
);

export const StatusBadge = ({ status }) => (
  <Pill className={STATUS_CLS[status] || "bg-slate-100"} data-testid="status-badge">{status}</Pill>
);

export const IdentityBadge = ({ status }) => {
  const s = ID_STATUS[status] || ID_STATUS.pending;
  return <Pill className={s.cls} data-testid="identity-badge">{s.label}</Pill>;
};

export const Card = ({ className = "", children, ...p }) => (
  <div className={cn("bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)} {...p}>{children}</div>
);

export const PageTitle = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-blue-950 tracking-tight">{title}</h1>
      {subtitle && <p className="text-slate-500 mt-1">{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const HelplineCards = ({ dense = false }) => (
  <div className="grid sm:grid-cols-2 gap-3">
    {HELPLINES.map((h) => (
      <a key={h.number} href={`tel:${h.number}`} data-testid={`helpline-${h.number}`}
        className={`flex items-center gap-4 bg-white border border-red-100 rounded-2xl ${dense ? "p-3" : "p-4"} hover:border-red-300 transition-colors`}>
        <span className="h-12 w-12 shrink-0 rounded-xl bg-red-600 text-white grid place-items-center"><Phone className="h-5 w-5" /></span>
        <span>
          <span className="block text-2xl font-extrabold text-red-600 leading-none">{h.number}</span>
          <span className="block text-sm font-semibold text-blue-950 mt-1">{h.label}</span>
          {!dense && <span className="block text-xs text-slate-500">{h.desc}</span>}
        </span>
      </a>
    ))}
  </div>
);

const UPDATE_ICON = { submitted: Send, assigned: Inbox, queued: Inbox, status: CheckCircle2, remark: MessageSquare, transfer: ArrowRightLeft };

export const Timeline = ({ updates, showVisibility = false }) => (
  <ol className="relative border-l-2 border-slate-200 ml-3 space-y-5" data-testid="status-timeline">
    {updates.map((u) => {
      const Icon = UPDATE_ICON[u.type] || Clock;
      return (
        <li key={u.id} className="ml-6" data-testid="timeline-item">
          <span className="absolute -left-[13px] h-6 w-6 rounded-full bg-white border-2 border-blue-600 grid place-items-center">
            <Icon className="h-3 w-3 text-blue-600" />
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-blue-950">{u.text}</span>
            {showVisibility && u.visibility === "internal" && <Pill className="bg-amber-50 text-amber-700"><Lock className="h-3 w-3" />Internal</Pill>}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{u.actor_name} · {fmtDate(u.created_at)}</div>
        </li>
      );
    })}
  </ol>
);

export const Field = ({ label, error, hint, children, htmlFor }) => (
  <div className="space-y-1.5">
    <label htmlFor={htmlFor} className="text-sm font-semibold text-blue-950">{label}</label>
    {children}
    {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
    {error && <p className="text-xs text-red-600 font-medium" data-testid={`error-${htmlFor}`}>{error}</p>}
  </div>
);

export const NativeSelect = ({ className = "", children, ...p }) => (
  <select className={`flex h-11 w-full rounded-lg border border-input bg-white px-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-600 ${className}`} {...p}>{children}</select>
);

export const Empty = ({ icon: Icon = Inbox, title, children }) => (
  <div className="text-center py-12 px-4" data-testid="empty-state">
    <Icon className="h-10 w-10 text-slate-300 mx-auto mb-3" />
    <p className="font-semibold text-blue-950">{title}</p>
    {children && <div className="text-sm text-slate-500 mt-1">{children}</div>}
  </div>
);
