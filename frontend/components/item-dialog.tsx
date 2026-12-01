"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCategories, useSaveItem } from "@/lib/queries";
import { errorText } from "@/lib/api";
import { CLASSES } from "@/lib/format";
import type { Item } from "@/lib/types";

const optNum = (max: number, what: string) =>
  z.string().trim().refine((v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max), {
    message: `${what} must be a number from 0 to ${max.toLocaleString()}.`,
  });

const schema = z.object({
  sku: z.string().trim().min(1, "Enter the SKU or item code.").max(60),
  name: z.string().trim().min(1, "Enter a name.").max(200),
  category: z.string().trim().max(80),
  unit_cost: optNum(10_000_000, "Unit cost"),
  stock_on_hand: optNum(10_000_000, "Stock"),
  label: z.string(),
  active: z.boolean(),
});
type Values = z.infer<typeof schema>;

const toNum = (v: string) => (v.trim() === "" ? null : Number(v));

export function ItemDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (o: boolean) => void; item?: Item }) {
  const cats = useCategories();
  const save = useSaveItem();
  const editing = !!item;
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: blank(item) });
  useEffect(() => {
    if (open) form.reset(blank(item));
  }, [open, item, form]);

  const labelItems = [{ value: "none", label: "Not validated" }, ...CLASSES.map((c, i) => ({ value: String(i), label: c }))];

  async function onSubmit(v: Values) {
    const body: Partial<Item> & { id?: number } = {
      id: item?.id,
      sku: v.sku,
      name: v.name,
      category: v.category,
      unit_cost: toNum(v.unit_cost),
      stock_on_hand: toNum(v.stock_on_hand),
      label: v.label === "none" ? null : (Number(v.label) as Item["label"]),
    };
    if (editing) body.active = v.active;
    try {
      await save.mutateAsync(body);
      toast.success(editing ? "Item saved" : "Item added");
      onOpenChange(false);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const err = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes to sales history come from CSV imports; here you can fix the item’s details and stock."
              : "New items appear in predictions after the next training run."}
          </DialogDescription>
        </DialogHeader>
        <form id="item-form" onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!err.sku}>
              <FieldLabel htmlFor="sku">SKU</FieldLabel>
              <Input id="sku" {...form.register("sku")} aria-invalid={!!err.sku} />
              <FieldError errors={[err.sku]} />
            </Field>
            <Field data-invalid={!!err.name}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input id="name" {...form.register("name")} aria-invalid={!!err.name} />
              <FieldError errors={[err.name]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="category">Category</FieldLabel>
              <Input id="category" list="item-categories" {...form.register("category")} />
              <datalist id="item-categories">
                {(cats.data ?? []).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field data-invalid={!!err.unit_cost}>
              <FieldLabel htmlFor="unit_cost">Unit cost (₱)</FieldLabel>
              <Input id="unit_cost" inputMode="decimal" {...form.register("unit_cost")} aria-invalid={!!err.unit_cost} />
              <FieldError errors={[err.unit_cost]} />
            </Field>
            <Field data-invalid={!!err.stock_on_hand}>
              <FieldLabel htmlFor="stock">Stock on hand</FieldLabel>
              <Input id="stock" inputMode="decimal" placeholder="Leave empty if not counted" {...form.register("stock_on_hand")} aria-invalid={!!err.stock_on_hand} />
              <FieldError errors={[err.stock_on_hand]} />
            </Field>
            <Field>
              <FieldLabel>Validated category</FieldLabel>
              <Controller control={form.control} name="label" render={({ field }) => (
                <Select items={labelItems} value={field.value} onValueChange={(v) => field.onChange(v ?? "none")}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {labelItems.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
              <FieldDescription>Set by inventory staff. Used as the training label.</FieldDescription>
            </Field>
            {editing && (
              <Field orientation="horizontal" className="sm:col-span-2">
                <Controller control={form.control} name="active" render={({ field }) => (
                  <Switch id="active" checked={field.value} onCheckedChange={field.onChange} />
                )} />
                <FieldLabel htmlFor="active" className="font-normal">Active (turned-off items are left out of analysis and recording)</FieldLabel>
              </Field>
            )}
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="item-form" disabled={save.isPending}>
            {save.isPending && <Spinner />} {editing ? "Save" : "Add item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function blank(item?: Item): Values {
  const s = (v: number | null | undefined) => (v == null ? "" : String(v));
  return {
    sku: item?.sku ?? "",
    name: item?.name ?? "",
    category: item?.category ?? "",
    unit_cost: s(item?.unit_cost),
    stock_on_hand: s(item?.stock_on_hand),
    label: item?.label == null ? "none" : String(item.label),
    active: item?.active ?? true,
  };
}
