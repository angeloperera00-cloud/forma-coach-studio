"use client";

import Link from "next/link";
import { Apple, BookOpen, ChevronRight, Dumbbell, FolderOpen, Plus, Salad, Users, type LucideIcon } from "lucide-react";
import type { RecentPlan } from "@/lib/data/queries";
import type { Client } from "@/lib/domain/types";
import { GOAL_LABELS } from "@/lib/domain/constants";
import { Avatar } from "@/components/ui/misc";
import { PlanStatusBadge } from "@/components/common/basics";
import { RelativeTime } from "@/components/common/relative-time";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/client";

/** The two things Tonia does every day. */
export function PrimaryActions() {
  return (
    <section aria-label="Crea" className="grid gap-3 sm:grid-cols-2 md:gap-4">
      <ActionCard href="/workouts/new" icon={Dumbbell} title="Nuova scheda allenamento" text="Giorni, esercizi, serie, ripetizioni e recupero" />
      <ActionCard href="/nutrition/new" icon={Salad} title="Nuova scheda alimentare" text="Pasti, alimenti, quantità e alternative" />
    </section>
  );
}

function ActionCard({ href, icon: Icon, title, text }: { href: string; icon: LucideIcon; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="group flex min-h-[112px] items-center gap-4 rounded-3xl bg-muted p-4 outline-none transition-colors hover:bg-[#ededf1] focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:min-h-[148px] sm:flex-col sm:items-start sm:justify-between sm:p-6"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-card text-forest shadow-card">
        <Icon className="size-6" />
      </span>
      <span className="flex min-w-0 flex-1 items-end justify-between gap-3 sm:w-full">
        <span className="min-w-0">
          <span className="block text-[17px] leading-tight font-semibold tracking-tight text-foreground sm:text-[19px]">{title}</span>
          <span className="mt-1 block text-[13.5px] leading-snug text-muted-foreground">{text}</span>
        </span>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-white shadow-[0_2px_6px_rgb(11_125_180/0.35)] transition-transform group-hover:scale-105" aria-hidden>
          <Plus className="size-5" strokeWidth={2.4} />
        </span>
      </span>
    </Link>
  );
}

const SHORTCUTS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/clients", label: "I miei clienti", icon: Users },
  { href: "/workouts", label: "Schede salvate", icon: FolderOpen },
  { href: "/exercises", label: "Libreria esercizi", icon: BookOpen },
  { href: "/foods", label: "Libreria alimenti", icon: Apple },
];

export function Shortcuts() {
  return (
    <nav aria-label="Scorciatoie" className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
      {SHORTCUTS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="flex min-h-[60px] items-center gap-3 rounded-2xl border bg-card px-3.5 py-3 text-[14.5px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/30"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pale text-forest">
            <Icon className="size-[18px]" />
          </span>
          <span className="min-w-0 leading-tight">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function RecentSheets({ plans }: { plans: RecentPlan[] }) {
  const { tn } = useI18n();
  return (
    <HomeSection title="Schede recenti" href="/workouts" linkLabel="Vedi tutte">
      {plans.length === 0 ? (
        <Empty text="Le schede che crei compariranno qui." />
      ) : (
        <ul className="flex flex-col">
          {plans.map((p) => (
            <li key={`${p.kind}-${p.id}`}>
              <Link
                href={p.kind === "workout" ? `/workouts/${p.id}` : `/nutrition/${p.id}`}
                className="group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/25"
              >
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", p.kind === "workout" ? "bg-pale text-forest" : "bg-muted text-forest")}>
                  {p.kind === "workout" ? <Dumbbell className="size-[18px]" /> : <Salad className="size-[18px]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold">{p.name}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                    {p.kind === "workout" ? "Allenamento" : "Alimentazione"} · {p.clientName ?? "Senza cliente"} ·{" "}
                    {p.kind === "workout" ? tn("{n} giorno", "{n} giorni", p.weekdays.length) : tn("{n} giorno", "{n} giorni", p.daysWithMeals.length)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <PlanStatusBadge status={p.status} kind={p.kind} size="sm" />
                  <RelativeTime date={p.updatedAt} className="text-[11.5px] text-muted-foreground" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  );
}

export function RecentClients({ clients }: { clients: Client[] }) {
  return (
    <HomeSection title="Clienti recenti" href="/clients" linkLabel="Tutti i clienti">
      {clients.length === 0 ? (
        <Empty text="Aggiungi il primo cliente da “Clienti” o direttamente mentre crei una scheda." />
      ) : (
        <ul className="flex flex-col">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                href={`/clients/${c.id}`}
                className="group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/25"
              >
                <Avatar src={c.avatarUrl} name={`${c.firstName} ${c.lastName}`} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold">
                    {c.firstName} {c.lastName}
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{GOAL_LABELS[c.goal]}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  );
}

function HomeSection({ title, href, linkLabel, children }: { title: string; href: string; linkLabel: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border bg-card p-2.5 md:p-3">
      <div className="flex items-center justify-between gap-3 px-2.5 pt-1.5 pb-2">
        <h2 className="text-[16px] font-semibold tracking-tight">{title}</h2>
        <Link href={href} className="rounded-lg px-1.5 py-1 text-[13.5px] font-medium text-primary hover:bg-pale">
          {linkLabel}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-2.5 pt-1 pb-4 text-[13.5px] text-muted-foreground">{text}</p>;
}
