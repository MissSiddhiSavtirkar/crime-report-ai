import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FilePlus2, FileText, Trash2, Clock, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, PageTitle, StatusBadge, Empty } from "@/components/common";
import { useApi, errMsg, fmtDate } from "@/lib/api";

const hoursLeft = (iso) => Math.max(0, Math.round((new Date(iso) - Date.now()) / 36e5));

export default function MyReports() {
  const api = useApi();
  const [reports, setReports] = useState(null);
  const [drafts, setDrafts] = useState(null);
  const load = useCallback(async () => {
    const [r, d] = await Promise.all([api.get("/reports"), api.get("/drafts")]);
    setReports(r.data);
    setDrafts(d.data);
  }, [api]);
  useEffect(() => { load().catch((e) => toast.error(errMsg(e))); }, [load]);

  const removeDraft = async (id) => {
    try { await api.delete(`/drafts/${id}`); toast.success("Draft deleted"); load(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="max-w-4xl" data-testid="my-reports-page">
      <PageTitle title="My reports" subtitle="Only you can see this list."
        action={<Button asChild className="h-11 bg-blue-600 hover:bg-blue-700"><Link to="/citizen/report/new" data-testid="my-reports-new"><FilePlus2 className="h-4 w-4 mr-2" />New report</Link></Button>} />
      <Tabs defaultValue="submitted">
        <TabsList className="mb-4 h-11">
          <TabsTrigger value="submitted" className="h-9 px-4" data-testid="tab-submitted">Submitted ({reports?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="drafts" className="h-9 px-4" data-testid="tab-drafts">Drafts ({drafts?.length ?? 0})</TabsTrigger>
        </TabsList>
        <TabsContent value="submitted" className="space-y-3">
          {reports?.length === 0 && <Card><Empty icon={FileText} title="No complaints yet">Reports you submit will appear here.</Empty></Card>}
          {reports?.map((r) => (
            <Link key={r.id} to={`/citizen/reports/${r.id}`} data-testid="report-list-item">
              <Card className="p-4 flex items-center justify-between gap-3 hover:border-blue-300 transition-colors mb-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-blue-600 tracking-wide">{r.reference}</p>
                  <p className="font-semibold text-blue-950 truncate">{r.title}</p>
                  <p className="text-sm text-slate-500">{r.category} · {fmtDate(r.created_at)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0"><StatusBadge status={r.status} /><ChevronRight className="h-5 w-5 text-slate-300" /></div>
              </Card>
            </Link>
          ))}
        </TabsContent>
        <TabsContent value="drafts" className="space-y-3">
          <p className="text-sm text-slate-500 flex items-center gap-2"><Clock className="h-4 w-4" />Drafts are private and deleted automatically 24 hours after you first save them.</p>
          {drafts?.length === 0 && <Card><Empty title="No drafts">Use “Save as draft” on the report form.</Empty></Card>}
          {drafts?.map((d) => (
            <Card key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="draft-item">
              <div className="min-w-0">
                <p className="font-semibold text-blue-950 truncate">{d.data.title || "Untitled draft"}</p>
                <p className="text-sm text-slate-500">{d.data.category || "No category"} · expires in about {hoursLeft(d.expires_at)}h</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Button asChild variant="outline" className="h-10"><Link to={`/citizen/report/new?draft=${d.id}`} data-testid="draft-resume">Resume</Link></Button>
                <Button variant="outline" className="h-10 text-red-600" onClick={() => removeDraft(d.id)} data-testid="draft-delete"><Trash2 className="h-4 w-4" /></Button>
              </div>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
