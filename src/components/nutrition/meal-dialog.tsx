"use client";

import * as React from "react";
import { Check, Copy, Plus } from "lucide-react";
import type { MealDef, NutritionDay } from "@/lib/domain/types";
import { MEAL_SLOTS, MEAL_SLOT_LABELS, type MealSlot } from "@/lib/domain/constants";
import { mealLabel } from "@/lib/domain/nutrition";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { CheckboxField, Field, Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FoodImagePicker } from "@/components/library/food-forms";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["Colazione", "Spuntino", "Pranzo", "Merenda", "Cena", "Pre-allenamento", "Post-allenamento", "Spuntino serale"];

export interface MealDraft {
  /** Built-in slot to reuse (when the name matches a removed default meal), otherwise a new custom meal. */
  slot: MealSlot | null;
  name: string;
  time: string | null;
  notes: string | null;
  preparation: string | null;
  imageUrl: string | null;
}

/** Create a meal ("+ Crea nuovo pasto") or edit an existing one (name, time, notes, preparation, image). */
export function MealDialog({
  open,
  onOpenChange,
  meal,
  existing,
  multiDay,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null → new meal */
  meal: MealDef | null;
  existing: MealDef[];
  multiDay: boolean;
  onSubmit: (draft: MealDraft) => void;
}) {
  const [name, setName] = React.useState("");
  const [time, setTime] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [preparation, setPreparation] = React.useState("");
  const [image, setImage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [prev, setPrev] = React.useState({ open, meal });
  if (prev.open !== open || prev.meal !== meal) {
    setPrev({ open, meal });
    if (open) {
      setName(meal ? mealLabel(meal) : "");
      setTime(meal?.time ?? "");
      setNotes(meal?.notes ?? "");
      setPreparation(meal?.preparation ?? "");
      setImage(meal?.imageUrl ?? null);
      setError(null);
    }
  }

  const taken = new Set(existing.map((m) => mealLabel(m).toLowerCase()));
  const suggestions = SUGGESTIONS.filter((s) => !taken.has(s.toLowerCase()));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) return setError("Inserisci il nome del pasto");
    if (existing.some((m) => m.slot !== meal?.slot && mealLabel(m).toLowerCase() === trimmed.toLowerCase())) return setError("Esiste già un pasto con questo nome");
    // A removed default meal ("Cena") gets its original slot back; any other name is a custom meal.
    const builtin = MEAL_SLOTS.find((s) => MEAL_SLOT_LABELS[s].toLowerCase() === trimmed.toLowerCase() && !existing.some((m) => m.slot === s));
    onSubmit({
      slot: meal ? meal.slot : (builtin ?? null),
      name: trimmed.slice(0, 40),
      time: time || null,
      notes: notes.trim() || null,
      preparation: preparation.trim() || null,
      imageUrl: image,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{meal ? "Modifica pasto" : "Crea nuovo pasto"}</DialogTitle>
            <DialogDescription>{multiDay ? "Il pasto (nome, orario, note) vale per tutti i giorni della scheda; gli alimenti si scelgono giorno per giorno." : "Nome, orario e indicazioni del pasto."}</DialogDescription>
          </DialogHeader>
          <Field label="Nome del pasto" htmlFor="meal-name" error={error ?? undefined}>
            <Input id="meal-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" placeholder="Es. Pre-allenamento" className="text-[16px] md:text-[14px]" aria-invalid={Boolean(error)} />
          </Field>
          {!meal && suggestions.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Suggerimenti">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setName(s)}
                  className={cn("h-8 rounded-full border px-3 text-[13px] font-medium", name === s ? "border-forest bg-forest text-white" : "bg-card hover:bg-muted")}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <Field label="Orario" htmlFor="meal-time" optional>
            <Input id="meal-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-36 text-[16px] md:text-[14px]" />
          </Field>
          <Field label="Note del pasto" htmlFor="meal-notes" optional>
            <Textarea id="meal-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={600} placeholder="Es. bere un bicchiere d'acqua prima del pasto" className="text-[16px] md:text-[14px]" />
          </Field>
          <Field label="Preparazione" htmlFor="meal-prep" optional>
            <Textarea id="meal-prep" rows={3} value={preparation} onChange={(e) => setPreparation(e.target.value)} maxLength={1500} placeholder="Come preparare il pasto" className="text-[16px] md:text-[14px]" />
          </Field>
          <Field label="Immagine" optional>
            <FoodImagePicker value={image} onChange={setImage} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annulla
            </Button>
            <Button type="submit">
              {meal ? <Check /> : <Plus />} {meal ? "Salva pasto" : "Crea pasto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Copy the foods of one meal to other days (replacing what is there). */
export function CopyMealDialog({
  open,
  onOpenChange,
  mealName,
  fromDay,
  days,
  filledDays,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  fromDay: number;
  days: NutritionDay[];
  /** days where this meal already has foods */
  filledDays: Set<number>;
  onConfirm: (to: number[]) => void;
}) {
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) setSelected(new Set());
  }
  const others = days.filter((d) => d.index !== fromDay);
  const overwrite = [...selected].filter((d) => filledDays.has(d));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Copia “{mealName}” su altri giorni</DialogTitle>
          <DialogDescription>Gli alimenti di questo pasto vengono copiati nei giorni scelti.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col">
          <CheckboxField checked={selected.size === others.length && others.length > 0} onChange={(on) => setSelected(new Set(on ? others.map((d) => d.index) : []))} label={<span className="font-semibold">Tutti i giorni</span>} />
          {others.map((d) => (
            <CheckboxField
              key={d.index}
              checked={selected.has(d.index)}
              onChange={(on) =>
                setSelected((s) => {
                  const next = new Set(s);
                  if (on) next.add(d.index);
                  else next.delete(d.index);
                  return next;
                })
              }
              label={d.name}
              hint={filledDays.has(d.index) ? "Ha già degli alimenti in questo pasto: verranno sostituiti" : undefined}
            />
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annulla
          </Button>
          <Button onClick={() => onConfirm([...selected])} disabled={selected.size === 0}>
            <Copy /> {overwrite.length ? "Copia e sostituisci" : "Copia"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
