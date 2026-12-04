"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Calculator, CopyPlus, GitBranchPlus, PencilLine, Trash2 } from "lucide-react";
import type { Food, MealEntry } from "@/lib/domain/types";
import { FOOD_SOURCE_LABELS, MEAL_UNITS, type MealUnit } from "@/lib/domain/constants";
import { entryQuality, scaleNutrients, type ValueQuality } from "@/lib/domain/nutrition";
import { Button } from "@/components/ui/button";
import { CheckboxField, Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/menus";
import { Thumb } from "@/components/common/basics";
import { cn, parseDecimal, round } from "@/lib/utils";
import type { ItemPatch } from "./use-nutrition-editor";

const toInput = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
const UNIT_LABEL: Record<MealUnit, string> = { g: "grammi (g)", ml: "millilitri (ml)", pz: "pezzi (pz)" };

export const QUALITY_LABEL: Record<ValueQuality, string> = { verified: "verificato", estimated: "stimato", unavailable: "valori n.d." };

export function QualityTag({ quality, className }: { quality: ValueQuality; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-px text-[10.5px] font-semibold",
        quality === "verified" ? "bg-pale text-forest" : quality === "estimated" ? "bg-[#fff4dc] text-[#7a4a00]" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {QUALITY_LABEL[quality]}
    </span>
  );
}

/** New quantity → new values (from the library when possible, otherwise proportional to what was there). */
export function patchForAmount(item: MealEntry, amount: number | null, food: Food | undefined, base: MealEntry = item): ItemPatch {
  if (amount === null) return { amount: null };
  if (item.nutritionSource === "food" && food) return { amount, unit: food.unit, ...scaleNutrients(food.per100, amount) };
  if (item.nutritionSource && base.amount && base.amount > 0) {
    const f = amount / base.amount;
    const s = (v: number | null, d: number) => (v === null ? null : round(v * f, d));
    return { amount, kcal: s(base.kcal, 0), protein: s(base.protein, 1), carbs: s(base.carbs, 1), fat: s(base.fat, 1) };
  }
  return { amount };
}

interface Props {
  item: MealEntry;
  food: Food | undefined;
  /** "Colazione · Giornata tipo" */
  context: string;
  index: number;
  total: number;
  onChange: (patch: ItemPatch) => void;
  onAddAlternative: () => void;
  onDuplicate: () => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}

/** Everything about one food of a meal. Changes apply immediately (undo is available). */
export function ItemDetails({ item, food, context, index, total, onChange, onAddAlternative, onDuplicate, onMove, onRemove }: Props) {
  // Proportional rescaling always starts from the values the item had when it was opened.
  const base = React.useRef(item);
  const [amount, setAmount] = React.useState(toInput(item.amount));
  const [amountError, setAmountError] = React.useState<string | null>(null);
  const [values, setValues] = React.useState({ kcal: toInput(item.kcal), protein: toInput(item.protein), carbs: toInput(item.carbs), fat: toInput(item.fat) });
  const [valuesError, setValuesError] = React.useState<string | null>(null);

  const fromLibrary = item.nutritionSource === "food" && Boolean(food);
  const quality = entryQuality(item, () => food?.source);
  const sourceText = item.foodId ? (food ? FOOD_SOURCE_LABELS[food.source] : "Alimento non più in libreria: valori salvati nella scheda") : item.nutritionSource === "manual" ? "Valori inseriti da te" : "Alimento senza valori nutrizionali";

  const commitAmount = (raw: string) => {
    setAmount(raw);
    const n = parseDecimal(raw);
    if (n !== null && (Number.isNaN(n) || n <= 0 || n > 5000)) return setAmountError("Inserisci una quantità tra 0 e 5000");
    setAmountError(null);
    const patch = patchForAmount(item, n === null ? null : round(n, 1), food, base.current);
    onChange(patch);
    if (!fromLibrary && patch.kcal !== undefined) setValues({ kcal: toInput(patch.kcal ?? null), protein: toInput(patch.protein ?? null), carbs: toInput(patch.carbs ?? null), fat: toInput(patch.fat ?? null) });
  };

  const commitValue = (key: keyof typeof values, raw: string) => {
    const next = { ...values, [key]: raw };
    setValues(next);
    const max = { kcal: 5000, protein: 500, carbs: 1000, fat: 500 };
    const parsed = {} as Record<keyof typeof values, number | null>;
    for (const k of Object.keys(next) as (keyof typeof values)[]) {
      const n = parseDecimal(next[k]);
      if (n !== null && (Number.isNaN(n) || n < 0 || n > max[k])) return setValuesError("Controlla i valori: solo numeri positivi.");
      parsed[k] = n === null ? null : round(n, k === "kcal" ? 0 : 1);
    }
    setValuesError(null);
    const any = Object.values(parsed).some((v) => v !== null);
    base.current = { ...item, ...parsed, amount: item.amount, nutritionSource: any ? "manual" : null };
    onChange({ ...parsed, nutritionSource: any ? "manual" : null });
  };

  const switchToManual = () => {
    base.current = { ...item, nutritionSource: "manual" };
    setValues({ kcal: toInput(item.kcal), protein: toInput(item.protein), carbs: toInput(item.carbs), fat: toInput(item.fat) });
    onChange({ nutritionSource: item.kcal === null && item.protein === null && item.carbs === null && item.fat === null ? null : "manual" });
  };

  const backToLibrary = () => {
    if (!food) return;
    const n = item.amount ?? food.servingSize;
    const scaled = scaleNutrients(food.per100, n);
    base.current = { ...item, ...scaled, amount: n, nutritionSource: "food" };
    onChange({ amount: n, unit: food.unit, ...scaled, nutritionSource: "food" });
    setAmount(toInput(n));
  };

  const fmt = (v: number | null, d: number) => (v === null ? "n.d." : v.toLocaleString("it-IT", { maximumFractionDigits: d }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Thumb src={item.imageUrl ?? food?.imageUrl} className="size-16 shrink-0 rounded-2xl bg-muted" contain sizes="64px" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-muted-foreground">
            {context}
            {item.alternative ? " · alternativa" : ""}
          </p>
          <label className="block">
            <span className="sr-only">Nome dell&apos;alimento</span>
            <input
              value={item.name}
              maxLength={80}
              onChange={(e) => onChange({ name: e.target.value })}
              className="h-9 w-full rounded-lg bg-transparent text-[17px] leading-tight font-semibold outline-none focus-visible:bg-muted focus-visible:px-2"
            />
          </label>
          <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
            <QualityTag quality={quality} /> {sourceText}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <Field label="Quantità" htmlFor={`amt-${item.id}`} error={amountError ?? undefined} hint={food?.servingLabel ? `Porzione tipo: ${food.servingLabel}` : undefined}>
          <Input id={`amt-${item.id}`} inputMode="decimal" value={amount} placeholder="—" onChange={(e) => commitAmount(e.target.value)} className="h-11 text-[16px] md:text-[15px]" aria-invalid={Boolean(amountError)} />
        </Field>
        <Field label="Unità">
          {fromLibrary && food ? (
            <div className="flex h-11 items-center rounded-xl border border-input bg-muted px-3 text-[14px] text-muted-foreground">{UNIT_LABEL[food.unit]}</div>
          ) : (
            <Select aria-label="Unità" value={item.unit ?? "g"} onValueChange={(u) => onChange({ unit: u })} options={MEAL_UNITS.map((u) => ({ value: u, label: UNIT_LABEL[u] }))} className="h-11" />
          )}
        </Field>
      </div>

      <section className="rounded-2xl border p-3" aria-labelledby={`val-${item.id}`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 id={`val-${item.id}`} className="text-[13px] font-semibold">
            Valori per la quantità indicata
          </h3>
          {fromLibrary ? (
            <Button type="button" variant="ghost" size="sm" className="h-7" onClick={switchToManual}>
              <PencilLine /> Modifica a mano
            </Button>
          ) : food && item.foodId ? (
            <Button type="button" variant="ghost" size="sm" className="h-7" onClick={backToLibrary}>
              <Calculator /> Usa la libreria
            </Button>
          ) : null}
        </div>
        {fromLibrary ? (
          <div className="grid grid-cols-4 gap-1.5 text-center">
            {(
              [
                ["Calorie", fmt(item.kcal, 0), "kcal"],
                ["Proteine", fmt(item.protein, 1), "g"],
                ["Carboidrati", fmt(item.carbs, 1), "g"],
                ["Grassi", fmt(item.fat, 1), "g"],
              ] as const
            ).map(([l, v, u]) => (
              <div key={l} className="min-w-0 rounded-xl bg-muted px-1 py-2">
                <div className="truncate text-[11px] text-muted-foreground">{l}</div>
                <div className="text-[14.5px] font-semibold tabular">
                  {v}
                  {v !== "n.d." && <span className="ml-0.5 text-[11px] font-normal text-muted-foreground">{u}</span>}
                </div>
              </div>
            ))}
            <p className="col-span-4 mt-1 text-left text-[11.5px] text-muted-foreground">Calcolati dalla libreria per {item.amount ?? "—"} {item.unit ?? ""}. I valori mancanti non vengono stimati.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
              {(
                [
                  ["kcal", "Calorie (kcal)"],
                  ["protein", "Proteine (g)"],
                  ["carbs", "Carboidrati (g)"],
                  ["fat", "Grassi (g)"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-[11.5px] text-muted-foreground">{label}</span>
                  <Input inputMode="decimal" value={values[k]} placeholder="—" onChange={(e) => commitValue(k, e.target.value)} className="h-10 px-2 text-center text-[16px] md:text-[14px]" />
                </label>
              ))}
            </div>
            {valuesError ? (
              <p className="mt-2 text-[12.5px] font-medium text-destructive">{valuesError}</p>
            ) : (
              <p className="mt-2 text-[11.5px] text-muted-foreground">Lascia vuoto ciò che non conosci: nei totali sarà indicato come non disponibile. I valori inseriti a mano contano come stimati.</p>
            )}
          </>
        )}
      </section>

      <Field label="Note per il cliente" htmlFor={`notes-${item.id}`} optional>
        <Textarea
          id={`notes-${item.id}`}
          rows={2}
          maxLength={300}
          value={item.notes ?? ""}
          onChange={(e) => onChange({ notes: e.target.value || null })}
          placeholder="Es. cotto al vapore, condimento a parte"
          className="text-[16px] md:text-[14px]"
        />
      </Field>

      {index > 0 && (
        <CheckboxField
          checked={item.alternative}
          onChange={(alternative) => onChange({ alternative })}
          label="È un'alternativa al precedente (“oppure”)"
          hint="Le alternative non vengono sommate nei totali."
        />
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={onAddAlternative} className="col-span-2 h-9">
          <GitBranchPlus /> Aggiungi alternativa (“oppure”)
        </Button>
        <Button variant="outline" size="sm" onClick={onDuplicate} className="h-9">
          <CopyPlus /> Duplica
        </Button>
        <Button variant="destructive-ghost" size="sm" onClick={onRemove} className="h-9">
          <Trash2 /> Elimina
        </Button>
        <Button variant="outline" size="sm" onClick={() => onMove(-1)} disabled={index === 0} className="h-9">
          <ArrowUp /> Su
        </Button>
        <Button variant="outline" size="sm" onClick={() => onMove(1)} disabled={index === total - 1} className="h-9">
          <ArrowDown /> Giù
        </Button>
      </div>
    </div>
  );
}
