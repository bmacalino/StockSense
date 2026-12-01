"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { CanvasFractalGrid } from "@/components/ui/canvas-fractal-grid";
import { TextureCard } from "@/components/ui/texture-card";
import { GradientHeading } from "@/components/ui/gradient-heading";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { Brand } from "@/components/brand";
import { errorText, post } from "@/lib/api";
import { useAuthStatus } from "@/lib/queries";
import type { User } from "@/lib/types";

function safeNext() {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export default function LoginPage() {
  const status = useAuthStatus();
  const reduce = useReducedMotion();
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const setup = status.data?.has_users === false;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (setup && password.length < 8) return setErr("Use at least 8 characters for the password.");
    setBusy(true);
    try {
      const user = setup
        ? await post<User>("/auth/setup", { name: name.trim(), email: email.trim(), password })
        : await post<User>("/auth/login", { email: email.trim(), password });
      qc.clear();
      qc.setQueryData(["me"], user);
      router.replace(setup ? "/data" : safeNext());
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden bg-background px-4 py-10">
      {!reduce && (
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-50">
          <CanvasFractalGrid dotSize={3} dotSpacing={22} dotOpacity={0.25} dotColor="rgba(91, 80, 220, 1)" glowColor="rgba(91, 80, 220, 1)"
            enableMouseGlow={false} enableNoise={false} initialPerformance="low" />
        </div>
      )}
      <div className="relative w-full max-w-md">
        <div className="mb-6 text-center">
          <Brand className="justify-center" />
          <GradientHeading size="md" weight="semi" className="mt-5">
            {setup ? "Set up your store" : "Know what’s moving"}
          </GradientHeading>
          <p className="-mt-1 text-sm text-muted-foreground">
            {setup
              ? "Create the first admin account. You can add staff accounts after."
              : "Fast, slow and obsolete stock, sorted by a random forest."}
          </p>
        </div>
        <TextureCard>
          <div className="p-6">
            {status.isPending ? (
              <div className="space-y-4">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : status.isError ? (
              <p className="text-sm text-destructive">{errorText(status.error)}</p>
            ) : (
              <form onSubmit={submit}>
                <FieldGroup>
                  {setup && (
                    <Field>
                      <FieldLabel htmlFor="name">Your name</FieldLabel>
                      <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                  )}
                  <Field>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  </Field>
                  <Field data-invalid={!!err}>
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <Input id="password" type="password" required autoComplete={setup ? "new-password" : "current-password"}
                      value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!err} />
                    {setup && !err && <FieldDescription>At least 8 characters.</FieldDescription>}
                    {err && <FieldError>{err}</FieldError>}
                  </Field>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    {busy && <Spinner />} {setup ? "Create admin account" : "Log in"}
                  </Button>
                </FieldGroup>
              </form>
            )}
          </div>
        </TextureCard>
        {!setup && status.data && (
          <p className="mt-4 text-center text-xs text-muted-foreground">Forgot your password? Ask an admin to set a new one.</p>
        )}
      </div>
    </div>
  );
}
