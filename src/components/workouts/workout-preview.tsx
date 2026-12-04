"use client";

import type { Exercise, WorkoutPlan } from "@/lib/domain/types";
import { MUSCLE_LABELS } from "@/lib/domain/constants";
import { advancedText, formatKg, formatRestLong, sortDays, supersetInfo, supersetKind } from "@/lib/domain/workout";
import { workoutDayLabel } from "@/lib/export/parts";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { Thumb } from "@/components/common/basics";
import { Wordmark } from "@/components/shell/brand";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: WorkoutPlan;
  byId: Map<string, Exercise>;
  clientName: string | null;
  onShare: () => void;
}

/** What the client will receive (same content and order as the PDF). */
export function WorkoutPreview({ open, onOpenChange, plan, byId, clientName, onShare }: Props) {
  const days = sortDays(plan.days);
  const date = new Date().toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-w-3xl flex-col gap-0 overflow-hidden bg-muted p-0 md:h-[min(860px,calc(100dvh-3rem))]",
          "max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b bg-card px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 pr-14 md:px-5">
          <div className="min-w-0">
            <DialogTitle className="text-[17px]">Anteprima</DialogTitle>
            <DialogDescription className="text-[12.5px]">Così la scheda arriverà al cliente.</DialogDescription>
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3 md:p-6">
          <article className="mx-auto max-w-[720px] rounded-2xl bg-card p-4 shadow-card md:p-8">
            <header className="flex items-start justify-between gap-4 border-b pb-4">
              <div className="min-w-0">
                <Wordmark className="text-[22px]" />
                <div className="text-[11px] font-medium text-muted-foreground">Personal Trainer Studio</div>
              </div>
              <div className="text-right text-[12px] text-muted-foreground">{date}</div>
            </header>
            <div className="py-4">
              <p className="text-[12px] font-semibold tracking-[0.06em] text-brand uppercase">Scheda di allenamento</p>
              <h2 className="mt-1 text-[22px] leading-tight font-bold">{plan.name || "Scheda senza nome"}</h2>
              {clientName && <p className="mt-1 text-[14px] text-muted-foreground">Per {clientName}</p>}
            </div>
            {days.length === 0 || days.every((d) => d.exercises.length === 0) ? (
              <p className="rounded-xl bg-muted px-4 py-6 text-center text-[13.5px] text-muted-foreground">Aggiungi esercizi per vedere l&apos;anteprima.</p>
            ) : (
              <div className="flex flex-col gap-6">
                {days.map((day, position) => {
                  if (day.exercises.length === 0) return null;
                  const groups = supersetInfo(day.exercises);
                  return (
                    <section key={day.id}>
                      <h3 className="rounded-xl bg-pale px-3 py-2 text-[15px] font-semibold text-forest">{workoutDayLabel(day, position)}</h3>
                      {day.notes && <p className="mt-2 px-1 text-[13px] text-muted-foreground">{day.notes}</p>}
                      <ol className="mt-2 flex flex-col divide-y">
                        {day.exercises.map((e, i) => {
                          const ex = byId.get(e.exerciseId);
                          const g = groups.get(e.id);
                          const adv = advancedText(e);
                          return (
                            <li key={e.id} className={cn("flex gap-3 py-3", g && "border-l-[3px] border-l-brand pl-2")}>
                              <Thumb src={ex?.imageUrls[0]} className="size-14 rounded-xl" sizes="56px" />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="text-[12px] font-semibold text-muted-foreground tabular">{i + 1}.</span>
                                  <span className="text-[15px] font-semibold">{ex?.name ?? "Esercizio"}</span>
                                  {g && (
                                    <span className="text-[11.5px] font-semibold text-forest">
                                      {supersetKind(g.size)} {g.label}
                                      {g.index}
                                    </span>
                                  )}
                                </div>
                                {ex && <div className="text-[12px] text-muted-foreground">{ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(", ")}</div>}
                                <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
                                  <Item label="Serie" value={String(e.sets)} />
                                  <Item label="Ripetizioni" value={e.reps} />
                                  <Item label="Carico" value={formatKg(e.weightKg)} />
                                  <Item label="Recupero" value={formatRestLong(e.restSeconds)} />
                                </dl>
                                {adv && <p className="mt-1 text-[12.5px] text-muted-foreground">{adv}</p>}
                                {e.notes && <p className="mt-1 text-[13px] leading-snug">{e.notes}</p>}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  );
                })}
              </div>
            )}
            {plan.notes && (
              <section className="mt-6 rounded-xl bg-muted px-4 py-3">
                <h3 className="text-[13px] font-semibold">Note</h3>
                <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-line">{plan.notes}</p>
              </section>
            )}
          </article>
        </div>
        <div className="flex justify-end gap-2 border-t bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Chiudi
          </Button>
          <Button variant="whatsapp" onClick={onShare}>
            <MessageCircle /> Condividi su WhatsApp
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate font-semibold tabular">{value}</dd>
    </div>
  );
}
