"use client";

import * as React from "react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import type { Client } from "@/lib/domain/types";
import { GOALS, GOAL_LABELS, type Goal } from "@/lib/domain/constants";
import { createClientAction } from "@/lib/actions/clients";
import { todayKey } from "@/lib/datetime";
import { whatsappNumber } from "@/lib/whatsapp";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/menus";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (client: Client) => void;
  /** Pre-filled name typed in a search box */
  initialName?: string;
}

/** Creates a client without leaving the editor. */
export function QuickClientDialog({ open, onOpenChange, onCreated, initialName }: Props) {
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [goal, setGoal] = React.useState<Goal>("maintenance");
  const [notes, setNotes] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  // Reset the form each time it opens.
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const [f = "", ...rest] = (initialName ?? "").trim().split(/\s+/);
      setFirstName(f);
      setLastName(rest.join(" "));
      setPhone("");
      setEmail("");
      setGoal("maintenance");
      setNotes("");
      setErrors({});
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next: Record<string, string> = {};
    if (!firstName.trim()) next.firstName = "Inserisci il nome";
    if (!lastName.trim()) next.lastName = "Inserisci il cognome";
    if (phone.trim() && !whatsappNumber(phone)) next.phone = "Numero non valido: scrivilo con il prefisso, es. +39 333 123 4567";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const res = await createClientAction({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim() || null,
      email: email.trim() || null,
      birthDate: null,
      gender: null,
      heightCm: null,
      goal,
      goalDetails: notes.trim() || null,
      status: "active",
      avatarUrl: null,
      startDate: todayKey(),
    });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    toast.success(`${res.data.firstName} ${res.data.lastName} aggiunto ai clienti`);
    onCreated(res.data);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nuovo cliente</DialogTitle>
          <DialogDescription>Il cliente viene salvato e selezionato subito, senza uscire dalla scheda.</DialogDescription>
        </DialogHeader>
        <form id="quick-client" onSubmit={submit} className="grid gap-3.5" noValidate>
          <div className="grid gap-3.5 min-[420px]:grid-cols-2">
            <Field label="Nome" htmlFor="qc-first" error={errors.firstName}>
              <Input id="qc-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={60} autoComplete="off" aria-invalid={Boolean(errors.firstName)} />
            </Field>
            <Field label="Cognome" htmlFor="qc-last" error={errors.lastName}>
              <Input id="qc-last" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={60} autoComplete="off" aria-invalid={Boolean(errors.lastName)} />
            </Field>
          </div>
          <Field label="Numero WhatsApp" htmlFor="qc-phone" error={errors.phone} hint="Con prefisso internazionale, es. +39 333 123 4567">
            <Input id="qc-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="off" placeholder="+39 333 123 4567" aria-invalid={Boolean(errors.phone)} />
          </Field>
          <Field label="Email" htmlFor="qc-email" optional error={errors.email}>
            <Input id="qc-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="off" aria-invalid={Boolean(errors.email)} />
          </Field>
          <Field label="Obiettivo">
            <Select aria-label="Obiettivo" value={goal} onValueChange={setGoal} options={GOALS.map((g) => ({ value: g, label: GOAL_LABELS[g] }))} />
          </Field>
          <Field label="Note" htmlFor="qc-notes" optional>
            <Textarea id="qc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={600} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Annulla
          </Button>
          <Button type="submit" form="quick-client" loading={busy}>
            {!busy && <UserPlus />} Crea cliente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
