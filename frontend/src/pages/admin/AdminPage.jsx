import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Users, Building2, FileText, Inbox, ScanFace, ScrollText, UserCog, Siren } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/common";
import { useApi, errMsg } from "@/lib/api";
import StationsTab from "@/pages/admin/StationsTab";
import ReportsTab from "@/pages/admin/ReportsTab";
import CitizensTab from "@/pages/admin/CitizensTab";
import { AuditTab, UsersTab } from "@/pages/admin/AuditUsersTabs";
import EmergenciesTab from "@/pages/admin/EmergenciesTab";

const Stat = ({ label, value, icon: Icon, testid }) => (
  <Card className="p-4" data-testid={testid}>
    <div className="flex items-center gap-2 text-sm text-slate-500"><Icon className="h-4 w-4" />{label}</div>
    <p className="text-3xl font-extrabold text-blue-950 mt-1">{value ?? "–"}</p>
  </Card>
);

export default function AdminPage() {
  const api = useApi();
  const [ov, setOv] = useState(null);
  const [tab, setTab] = useState("emergencies");
  const [reportFilter, setReportFilter] = useState("");
  const loadOv = useCallback(() => api.get("/admin/overview").then(({ data }) => setOv(data)).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { loadOv(); }, [loadOv]);

  const viewStationReports = (sid) => { setReportFilter(sid); setTab("reports"); };

  return (
    <div className="space-y-6" data-testid="admin-page">
      <div><p className="text-slate-500">Restricted administrator panel</p><h1 className="text-2xl sm:text-3xl font-bold text-blue-950">Administration</h1></div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat label="Citizens" value={ov?.citizens} icon={Users} testid="admin-stat-citizens" />
        <Stat label="Stations" value={ov?.stations} icon={Building2} testid="admin-stat-stations" />
        <Stat label="Active stations" value={ov?.active_stations} icon={Building2} testid="admin-stat-active-stations" />
        <Stat label="Reports" value={ov?.reports} icon={FileText} testid="admin-stat-reports" />
        <Stat label="Unassigned" value={ov?.unassigned} icon={Inbox} testid="admin-stat-unassigned" />
        <Stat label="ID manual review" value={ov?.manual_review} icon={ScanFace} testid="admin-stat-review" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <div className="overflow-x-auto"><TabsList className="h-11">
          <TabsTrigger value="emergencies" className="h-9" data-testid="admin-tab-emergencies"><Siren className="h-4 w-4 mr-1.5" />Emergencies</TabsTrigger>
          <TabsTrigger value="stations" className="h-9" data-testid="admin-tab-stations"><Building2 className="h-4 w-4 mr-1.5" />Stations</TabsTrigger>
          <TabsTrigger value="reports" className="h-9" data-testid="admin-tab-reports"><FileText className="h-4 w-4 mr-1.5" />Reports</TabsTrigger>
          <TabsTrigger value="citizens" className="h-9" data-testid="admin-tab-citizens"><Users className="h-4 w-4 mr-1.5" />Citizens</TabsTrigger>
          <TabsTrigger value="audit" className="h-9" data-testid="admin-tab-audit"><ScrollText className="h-4 w-4 mr-1.5" />Audit log</TabsTrigger>
          <TabsTrigger value="users" className="h-9" data-testid="admin-tab-users"><UserCog className="h-4 w-4 mr-1.5" />Users</TabsTrigger>
        </TabsList></div>
        <TabsContent value="emergencies" className="mt-4"><EmergenciesTab /></TabsContent>
        <TabsContent value="stations" className="mt-4"><StationsTab onChanged={loadOv} onViewReports={viewStationReports} /></TabsContent>
        <TabsContent value="reports" className="mt-4"><ReportsTab filter={reportFilter} setFilter={setReportFilter} onChanged={loadOv} /></TabsContent>
        <TabsContent value="citizens" className="mt-4"><CitizensTab onChanged={loadOv} /></TabsContent>
        <TabsContent value="audit" className="mt-4"><AuditTab /></TabsContent>
        <TabsContent value="users" className="mt-4"><UsersTab /></TabsContent>
      </Tabs>
    </div>
  );
}
