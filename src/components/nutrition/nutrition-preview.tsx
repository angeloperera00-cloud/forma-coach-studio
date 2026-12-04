"use client";

import { MessageCircle } from "lucide-react";
import type { NutritionPlan } from "@/lib/domain/types";
import type { FoodSource } from "@/lib/domain/constants";
import { cellEntries, formatAmount, groupAlternatives, mealLabel, normalizeNutritionSettings, summarizeQuality, totalLabel, totalsText } from "@/lib/domain/nutrition";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { Thumb } from "@/components/common/basics";
import { Wordmark } from "@/components/shell/brand";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: NutritionPlan;
  clientName: string | null;
  sourceOf: (foodId: string) => FoodSource | undefined;
  onShare: () => void;
}

/** What the client will receive (same content and order as the PDF). */
export function NutritionPreview({ open, onOpenChange, plan, clientName, sourceOf, onShare }: Props) {
  const settings = normalizeNutritionSettings(plan.settings, plan.meals);
  const date = new Date().toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
  const days = settings.days.filter((d) => plan.meals.some((m) => m.day === d.index));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-w-3xl flex-col gap-0 overflow-hidden bg-muted p-0 md:h-[min(860px,calc(100dvh-3rem))]",
          "max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b bg-card px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pr-14 pb-3 md:px-5">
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
              <p className="text-[12px] font-semibold tracking-[0.06em] text-brand uppercase">Scheda alimentare</p>
              <h2 className="mt-1 text-[22px] leading-tight font-bold">{plan.name || "Scheda alimentare"}</h2>
              {clientName && <p className="mt-1 text-[14px] text-muted-foreground">Per {clientName}</p>}
            </div>
            {days.length === 0 ? (
              <p className="rounded-xl bg-muted px-4 py-6 text-center text-[13.5px] text-muted-foreground">Aggiungi alimenti per vedere l&apos;anteprima.</p>
            ) : (
              <div className="flex flex-col gap-6">
                {days.map((day) => {
                  const summary = summarizeQuality(
                    plan.meals.filter((m) => m.day === day.index),
                    sourceOf,
                  );
                  return (
                    <section key={day.index}>
                      <h3 className="rounded-xl bg-pale px-3 py-2 text-[15px] font-semibold text-forest">{day.name}</h3>
                      <div className="mt-2 flex flex-col divide-y">
                        {settings.meals.map((meal) => {
                          const items = cellEntries(plan.meals, day.index, meal.slot);
                          if (items.length === 0) return null;
                          return (
                            <div key={meal.slot} className="py-3">
                              <div className="flex items-baseline justify-between gap-3">
                                <h4 className="text-[15px] font-semibold">{mealLabel(meal)}</h4>
                                {meal.time && <span className="text-[12.5px] font-medium text-muted-foreground tabular">ore {meal.time}</span>}
                              </div>
                              <ul className="mt-1.5 flex flex-col gap-2">
                                {groupAlternatives(items).map(({ main, alternatives }) => (
                                  <li key={main.id}>
                                    <PreviewItem name={main.name} amount={formatAmount(main.amount, main.unit)} notes={main.notes} image={main.imageUrl} />
                                    {alternatives.map((a) => (
                                      <div key={a.id} className="mt-1 ml-6 border-l-2 border-brand/40 pl-3">
                                        <span className="text-[11.5px] font-semibold tracking-wide text-forest uppercase">oppure</span>
                                        <PreviewItem name={a.name} amount={formatAmount(a.amount, a.unit)} notes={a.notes} image={a.imageUrl} />
                                      </div>
                                    ))}
                                  </li>
                                ))}
                              </ul>
                              {meal.notes && <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{meal.notes}</p>}
                              {meal.preparation && (
                                <p className="mt-1.5 text-[13px] leading-snug whitespace-pre-line">
                                  <span className="font-semibold">Preparazione: </span>
                                  {meal.preparation}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {summary.entries > 0 && (
                        <p className="mt-1 rounded-xl bg-muted px-3 py-2 text-[12.5px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{totalLabel(summary)}:</span> {totalsText(summary)}
                          {summary.unknown > 0 && ` · ${summary.unknown === 1 ? "1 alimento" : `${summary.unknown} alimenti`} senza valori`}
                        </p>
                      )}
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
          <Button variant="whatsapp" onClick={onShare} disabled={days.length === 0}>
            <MessageCircle /> Condividi su WhatsApp
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PreviewItem({ name, amount, notes, image }: { name: string; amount: string; notes: string | null; image: string | null }) {
  return (
    <div className="flex items-start gap-3">
      <Thumb src={image} className="size-10 shrink-0 rounded-lg bg-muted" contain sizes="40px" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[14px] font-medium">{name}</span>
          {amount && <span className="text-[13.5px] font-semibold tabular">{amount}</span>}
        </div>
        {notes && <p className="text-[12.5px] leading-snug text-muted-foreground">{notes}</p>}
      </div>
    </div>
  );
}
