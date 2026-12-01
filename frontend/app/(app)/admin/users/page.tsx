"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PlusIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError, PageHeader, PageSkeleton, Panel } from "@/components/page";
import { useMe, useSaveUser, useUsers } from "@/lib/queries";
import { errorText } from "@/lib/api";
import { when } from "@/lib/format";
import type { Role, User } from "@/lib/types";

const ROLE_ITEMS = [
  { value: "staff", label: "Staff" },
  { value: "admin", label: "Admin" },
];

export default function UsersPage() {
  const q = useUsers();
  const me = useMe();
  const [edit, setEdit] = useState<User | "new" | null>(null);
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <LoadError error={q.error} />;
  return (
    <>
      <PageHeader title="Users" description="Staff can see the overview and every item’s classification. Admins also import data, train models, edit items and manage accounts."
        actions={<Button onClick={() => setEdit("new")}><PlusIcon /> Add user</Button>} />
      <Panel>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.data.map((u) => (
                <TableRow key={u.id} className="cursor-pointer" onClick={() => setEdit(u)}>
                  <TableCell className="font-medium">{u.name}{u.id === me.data?.id && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell><Badge variant={u.role === "admin" ? "default" : "secondary"} className="capitalize">{u.role}</Badge></TableCell>
                  <TableCell>{u.active ? "Active" : <span className="text-muted-foreground">Turned off</span>}</TableCell>
                  <TableCell className="text-muted-foreground">{when(u.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
      <UserDialog target={edit} onClose={() => setEdit(null)} self={me.data?.id} />
    </>
  );
}

function UserDialog({ target, onClose, self }: { target: User | "new" | null; onClose: () => void; self?: number }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && <UserForm key={target === "new" ? "new" : target.id} u={target === "new" ? null : target} onClose={onClose} self={self} />}
      </DialogContent>
    </Dialog>
  );
}

function UserForm({ u, onClose, self }: { u: User | null; onClose: () => void; self?: number }) {
  const save = useSaveUser();
  const isNew = !u;
  const [name, setName] = useState(u?.name ?? "");
  const [email, setEmail] = useState(u?.email ?? "");
  const [role, setRole] = useState<Role>(u?.role ?? "staff");
  const [active, setActive] = useState(u?.active ?? true);
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if ((isNew || password) && password.length < 8) return setErr("Use at least 8 characters for the password.");
    try {
      if (isNew) await save.mutateAsync({ name, email, password, role });
      else await save.mutateAsync({ id: u!.id, name, role, active, ...(password ? { password } : {}) });
      toast.success(isNew ? `Added ${name}` : "Saved");
      onClose();
    } catch (e) {
      setErr(errorText(e));
    }
  }
  return (
    <>
        <DialogHeader>
          <DialogTitle>{isNew ? "Add user" : `Edit ${u?.name}`}</DialogTitle>
          <DialogDescription>{isNew ? "Share the email and password with them; they can change the password after logging in." : u?.email}</DialogDescription>
        </DialogHeader>
        <form id="user-form" onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="u-name">Name</FieldLabel>
              <Input id="u-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            {isNew && (
              <Field>
                <FieldLabel htmlFor="u-email">Email</FieldLabel>
                <Input id="u-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            )}
            <Field>
              <FieldLabel>Role</FieldLabel>
              <Select items={ROLE_ITEMS} value={role} onValueChange={(v) => v && setRole(v as Role)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLE_ITEMS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field data-invalid={!!err}>
              <FieldLabel htmlFor="u-pw">{isNew ? "Password" : "New password"}</FieldLabel>
              <Input id="u-pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder={isNew ? "" : "Leave empty to keep the current one"} />
              <FieldDescription>At least 8 characters.</FieldDescription>
              {err && <FieldError>{err}</FieldError>}
            </Field>
            {!isNew && u?.id !== self && (
              <Field orientation="horizontal">
                <Switch id="u-active" checked={active} onCheckedChange={setActive} />
                <FieldLabel htmlFor="u-active" className="font-normal">Account is active (turned-off accounts can’t log in)</FieldLabel>
              </Field>
            )}
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="user-form" disabled={save.isPending}>{save.isPending && <Spinner />} {isNew ? "Add user" : "Save"}</Button>
        </DialogFooter>
    </>
  );
}
