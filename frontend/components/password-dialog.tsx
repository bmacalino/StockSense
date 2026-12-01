"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useChangePassword } from "@/lib/queries";
import { errorText } from "@/lib/api";

export function PasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const change = useChangePassword();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 8) return setErr("The new password needs at least 8 characters.");
    try {
      await change.mutateAsync({ current: cur, new: next });
      toast.success("Password changed");
      setCur("");
      setNext("");
      setErr("");
      onOpenChange(false);
    } catch (e) {
      setErr(errorText(e));
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>Use at least 8 characters.</DialogDescription>
        </DialogHeader>
        <form id="pw-form" onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="pw-cur">Current password</FieldLabel>
              <Input id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
            </Field>
            <Field data-invalid={!!err}>
              <FieldLabel htmlFor="pw-new">New password</FieldLabel>
              <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
              {err && <FieldError>{err}</FieldError>}
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="pw-form" disabled={change.isPending}>
            {change.isPending && <Spinner />} Change password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
