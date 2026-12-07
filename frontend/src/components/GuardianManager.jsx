import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Phone, Mail, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, Field, Empty } from "@/components/common";
import { useApi, errMsg } from "@/lib/api";
import { MobileInput, validMobile, MOBILE_IN_MSG, EMAIL_RE, hasLetters } from "@/components/MobileInput";

const EMPTY = { name: "", relationship: "", mobile: "", email: "" };

function validate(f) {
  const e = {};
  if (f.name.trim().length < 2 || !hasLetters(f.name)) e.c_name = "Enter a name";
  if (f.relationship.trim().length < 2 || !hasLetters(f.relationship)) e.c_rel = "Enter the relationship";
  if (!validMobile(f.mobile)) e.c_mobile = MOBILE_IN_MSG;
  if (f.email && !EMAIL_RE.test(f.email.trim())) e.c_email = "Enter a valid email";
  return e;
}

function ContactDialog({ open, onClose, initial, onSave }) {
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF({ ...EMPTY, ...(initial || {}), email: initial?.email || "" }); setErrors({}); } }, [open, initial]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const er = validate(f);
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    await onSave({ name: f.name.trim(), relationship: f.relationship.trim(), mobile: f.mobile.trim(), email: f.email.trim() || null });
    setBusy(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="contact-dialog">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit guardian" : "Add trusted guardian"}</DialogTitle>
          <DialogDescription>Saved privately to your account. Add an email so they can receive SOS alerts with a private tracking link.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Name *" htmlFor="c_name" error={errors.c_name}><Input id="c_name" className="h-11" value={f.name} onChange={set("name")} data-testid="contact-name" /></Field>
          <Field label="Relationship *" htmlFor="c_rel" error={errors.c_rel}><Input id="c_rel" placeholder="Mother, Friend…" className="h-11" value={f.relationship} onChange={set("relationship")} data-testid="contact-relationship" /></Field>
          <Field label="Mobile number *" htmlFor="c_mobile" error={errors.c_mobile}><MobileInput id="c_mobile" value={f.mobile} onChange={set("mobile")} testid="contact-mobile" invalid={!!errors.c_mobile} /></Field>
          <Field label="Email (optional)" htmlFor="c_email" error={errors.c_email}><Input id="c_email" type="email" className="h-11" value={f.email} onChange={set("email")} data-testid="contact-email" /></Field>
          <Button type="submit" disabled={busy} className="w-full h-12 bg-blue-600 hover:bg-blue-700" data-testid="contact-save">
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save guardian
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const GuardianManager = () => {
  const api = useApi();
  const [items, setItems] = useState(null);
  const [dialog, setDialog] = useState({ open: false, item: null });
  const [confirmId, setConfirmId] = useState(null);
  const load = useCallback(async () => { const { data } = await api.get("/contacts"); setItems(data); }, [api]);
  useEffect(() => { load().catch((e) => toast.error(errMsg(e))); }, [load]);

  const save = async (body) => {
    try {
      if (dialog.item) await api.put(`/contacts/${dialog.item.id}`, body);
      else await api.post("/contacts", body);
      toast.success("Guardian saved");
      setDialog({ open: false, item: null });
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (id) => {
    try { await api.delete(`/contacts/${id}`); toast.success("Guardian removed"); setConfirmId(null); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-3" data-testid="guardian-manager">
      {items?.length === 0 && <Card><Empty icon={Users} title="No trusted guardians yet">Add up to 5 people you trust.</Empty></Card>}
      {items?.map((c) => (
        <Card key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="guardian-card">
          <div className="min-w-0">
            <p className="font-semibold text-blue-950">{c.name} <span className="text-slate-500 font-normal">· {c.relationship}</span></p>
            <p className="text-sm text-slate-600 flex flex-wrap gap-x-4"><span><Phone className="inline h-3.5 w-3.5 mr-1" />{c.mobile}</span>{c.email && <span className="break-all"><Mail className="inline h-3.5 w-3.5 mr-1" />{c.email}</span>}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" className="h-10" onClick={() => setDialog({ open: true, item: c })} data-testid="guardian-edit"><Pencil className="h-4 w-4 mr-1" />Edit</Button>
            {confirmId === c.id
              ? <Button variant="destructive" className="h-10" onClick={() => remove(c.id)} data-testid="guardian-confirm-remove">Confirm remove</Button>
              : <Button variant="outline" className="h-10 text-red-600" onClick={() => setConfirmId(c.id)} data-testid="guardian-remove"><Trash2 className="h-4 w-4 mr-1" />Remove</Button>}
          </div>
        </Card>
      ))}
      {items && items.length < 5 && (
        <Button variant="outline" className="h-12 w-full border-dashed" onClick={() => setDialog({ open: true, item: null })} data-testid="guardian-add">
          <Plus className="h-4 w-4 mr-2" />Add trusted guardian
        </Button>
      )}
      <ContactDialog open={dialog.open} initial={dialog.item} onClose={() => setDialog({ open: false, item: null })} onSave={save} />
    </div>
  );
};
