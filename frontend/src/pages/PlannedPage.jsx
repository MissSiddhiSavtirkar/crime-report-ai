import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, PlannedBadge } from "@/components/common";

export default function PlannedPage({ title, icon: Icon, tone = "blue", phase, intro, points = [] }) {
  const tones = { indigo: "bg-indigo-50 text-indigo-600", emerald: "bg-emerald-50 text-emerald-600", blue: "bg-blue-50 text-blue-600" };
  return (
    <div className="max-w-3xl" data-testid={`planned-page-${title.toLowerCase().replace(/\s+/g, "-")}`}>
      <Card className="p-6 sm:p-8">
        <div className={`h-16 w-16 rounded-2xl grid place-items-center mb-5 ${tones[tone]}`}><Icon className="h-8 w-8" /></div>
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-blue-950">{title}</h1>
          <PlannedBadge phase={phase} />
        </div>
        <p className="text-slate-600 text-base mb-6">{intro}</p>
        <p className="text-sm font-semibold text-blue-950 mb-2">What this module will do</p>
        <ul className="space-y-2 mb-6">
          {points.map((p) => <li key={p} className="flex gap-2 text-slate-600"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-slate-400 shrink-0" />{p}</li>)}
        </ul>
        <p className="text-sm text-slate-500 mb-6">This feature is not active yet. Nothing on this page sends data or performs actions.</p>
        <Button asChild variant="outline" className="h-11"><Link to="/citizen" data-testid="planned-back-home">Back to home</Link></Button>
      </Card>
    </div>
  );
}
