"use client";

import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { Client } from "@/lib/domain/types";
import { CLIENT_STATUSES, CLIENT_STATUS_LABELS, GENDERS, GENDER_LABELS, GOALS, GOAL_LABELS } from "@/lib/domain/constants";
import { createClientAction, updateClientAction } from "@/lib/actions/clients";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/menus";
import { Segmented } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/common/image-upload";
import { parseDecimal } from "@/lib/utils";
import { todayKey } from "@/lib/datetime";
import { useI18n } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/core";
import { whatsappNumber } from "@/lib/whatsapp";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const optionalNumber = (min: number, max: number, message: string) =>
  z.string().refine((v) => {
    const n = parseDecimal(v);
    return n === null || (!Number.isNaN(n) && n >= min && n <= max);
  }, message);

const formSchema = z.object({
  firstName: z.string().trim().min(1, msg("Inserisci il nome")).max(60, msg("Massimo 60 caratteri")),
  lastName: z.string().trim().min(1, msg("Inserisci il cognome")).max(60, msg("Massimo 60 caratteri")),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === "" || z.email().safeParse(v).success, msg("Email non valida")),
  phone: z
    .string()
    .trim()
    .max(30, msg("Massimo 30 caratteri"))
    .refine((v) => v === "" || whatsappNumber(v) !== null, msg("Numero non valido: scrivilo con il prefisso, es. +39 333 123 4567")),
  birthDate: z.string().refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayKey()), msg("Data di nascita non valida")),
  gender: z.enum([...GENDERS, ""]),
  heightCm: optionalNumber(80, 250, msg("Altezza tra 80 e 250 cm")),
  goal: z.enum(GOALS, msg("Seleziona un obiettivo")),
  goalDetails: z.string().trim().max(600, msg("Massimo 600 caratteri")),
  status: z.enum(CLIENT_STATUSES),
  avatarUrl: z.string().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("Data non valida")),
});
type FormValues = z.infer<typeof formSchema>;

function defaults(client?: Client | null): FormValues {
  return {
    firstName: client?.firstName ?? "",
    lastName: client?.lastName ?? "",
    email: client?.email ?? "",
    phone: client?.phone ?? "",
    birthDate: client?.birthDate ?? "",
    gender: client?.gender ?? "",
    heightCm: client?.heightCm != null ? String(client.heightCm).replace(".", ",") : "",
    goal: client?.goal ?? "recomposition",
    goalDetails: client?.goalDetails ?? "",
    status: client?.status ?? "active",
    avatarUrl: client?.avatarUrl ?? null,
    startDate: client?.startDate ?? todayKey(),
  };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: Client | null;
  onSaved?: (client: Client) => void;
}

export function ClientFormSheet({ open, onOpenChange, client, onSaved }: Props) {
  const { t } = useI18n();
  const router = useRouter();
  const editing = Boolean(client);
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: defaults(client) });
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = form;

  React.useEffect(() => {
    if (open) reset(defaults(client));
  }, [open, client, reset]);
  // "Altri dettagli" starts closed at every opening and opens by itself when one of its fields has an error.
  const [more, setMore] = React.useState(false);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setMore(false);
  }
  const showMore = more || Boolean(errors.birthDate || errors.heightCm || errors.startDate);

  const onSubmit = async (v: FormValues) => {
    const payload = {
      firstName: v.firstName,
      lastName: v.lastName,
      email: v.email || null,
      phone: v.phone || null,
      birthDate: v.birthDate || null,
      gender: v.gender || null,
      heightCm: parseDecimal(v.heightCm),
      goal: v.goal,
      goalDetails: v.goalDetails || null,
      status: v.status,
      avatarUrl: v.avatarUrl,
      startDate: v.startDate,
    };
    const res = client ? await updateClientAction(client.id, payload) : await createClientAction(payload);
    if (!res.ok) {
      for (const [path, message] of Object.entries(res.fieldErrors ?? {})) {
        if (path in v) setError(path as keyof FormValues, { message });
      }
      toast.error(res.error);
      return;
    }
    toast.success(editing ? t("Cliente aggiornato") : t("{firstName} è stato aggiunto ai clienti", { firstName: res.data.firstName }));
    onOpenChange(false);
    onSaved?.(res.data);
    if (!editing && !onSaved) router.push(`/clients/${res.data.id}`);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-w-[560px]">
        <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col" noValidate>
          <SheetHeader>
            <SheetTitle>{editing ? t("Modifica cliente") : t("Nuovo cliente")}</SheetTitle>
            <SheetDescription>{editing ? "Aggiorna i dati del cliente." : "Bastano nome e cognome: il resto puoi aggiungerlo dopo."}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" htmlFor="firstName" error={errors.firstName?.message}>
                <Input id="firstName" autoComplete="given-name" aria-invalid={!!errors.firstName} {...register("firstName")} />
              </Field>
              <Field label="Cognome" htmlFor="lastName" error={errors.lastName?.message}>
                <Input id="lastName" autoComplete="family-name" aria-invalid={!!errors.lastName} {...register("lastName")} />
              </Field>
            </div>
            <Field label="Numero WhatsApp" htmlFor="phone" error={errors.phone?.message} hint="Con prefisso internazionale, es. +39 333 123 4567" optional>
              <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+39 333 123 4567" aria-invalid={!!errors.phone} {...register("phone")} />
            </Field>
            <Field label="Email" htmlFor="email" error={errors.email?.message} optional>
              <Input id="email" type="email" inputMode="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
            </Field>
            <Field label="Obiettivo" htmlFor="goal" error={errors.goal?.message}>
              <Controller
                control={control}
                name="goal"
                render={({ field }) => <Select id="goal" value={field.value} onValueChange={field.onChange} options={GOALS.map((g) => ({ value: g, label: t(GOAL_LABELS[g]) }))} />}
              />
            </Field>
            <Field label="Note" htmlFor="goalDetails" error={errors.goalDetails?.message} optional>
              <Textarea id="goalDetails" rows={3} placeholder="Es. obiettivo nei dettagli, infortuni, preferenze, orari…" {...register("goalDetails")} />
            </Field>

            <div className="rounded-2xl border">
              <button
                type="button"
                aria-expanded={showMore}
                aria-controls="client-more"
                onClick={() => setMore(!showMore)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-[14px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
              >
                <span>
                  Altri dettagli <span className="font-normal text-muted-foreground">(facoltativi)</span>
                </span>
                <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", showMore && "rotate-180")} aria-hidden />
              </button>
              <div id="client-more" hidden={!showMore} className="grid gap-4 border-t px-4 pt-4 pb-5">
                <Controller
                  control={control}
                  name="avatarUrl"
                  render={({ field }) => <ImageUpload value={field.value} onChange={field.onChange} folder="avatars" shape="circle" label="Carica foto profilo" />}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Data di nascita" htmlFor="birthDate" error={errors.birthDate?.message} optional>
                    <Input id="birthDate" type="date" max={todayKey()} aria-invalid={!!errors.birthDate} {...register("birthDate")} />
                  </Field>
                  <Field label="Sesso" htmlFor="gender" optional>
                    <Controller
                      control={control}
                      name="gender"
                      render={({ field }) => (
                        <Select id="gender" value={field.value || null} onValueChange={field.onChange} placeholder="Non specificato" options={GENDERS.map((g) => ({ value: g, label: t(GENDER_LABELS[g]) }))} />
                      )}
                    />
                  </Field>
                  <Field label="Altezza (cm)" htmlFor="heightCm" error={errors.heightCm?.message} optional>
                    <Input id="heightCm" inputMode="decimal" placeholder="es. 170" aria-invalid={!!errors.heightCm} {...register("heightCm")} />
                  </Field>
                  <Field label="Cliente dal" htmlFor="startDate" error={errors.startDate?.message}>
                    <Input id="startDate" type="date" aria-invalid={!!errors.startDate} {...register("startDate")} />
                  </Field>
                </div>
                <Field label="Stato">
                  <Controller
                    control={control}
                    name="status"
                    render={({ field }) => (
                      <Segmented
                        aria-label="Stato cliente"
                        value={field.value}
                        onValueChange={field.onChange}
                        options={CLIENT_STATUSES.map((st) => ({ value: st, label: t(CLIENT_STATUS_LABELS[st]) }))}
                        className="self-start"
                      />
                    )}
                  />
                </Field>
              </div>
            </div>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              
              {t("Annulla")}
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? t("Salva modifiche") : t("Aggiungi cliente")}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
