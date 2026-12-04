"use client";

import * as React from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, ChefHat, Plus, Search, Trash2 } from "lucide-react";
import type { Food, MealEntry } from "@/lib/domain/types";
import { FOOD_CATEGORIES, FOOD_CATEGORY_LABELS, FOOD_SOURCE_LABELS, FOOD_UNITS, type FoodCategory, type FoodUnit } from "@/lib/domain/constants";
import { computeRecipe, mealFieldsFromFood, scaleNutrients } from "@/lib/domain/nutrition";
import { saveFoodAction, saveRecipeAction } from "@/lib/actions/library";
import { uuid } from "@/lib/id";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/overlays";
import { CheckboxField, Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/menus";
import { Button } from "@/components/ui/button";
import { Thumb } from "@/components/common/basics";
import { FoodImagePicker } from "@/components/library/food-forms";
import { cn, matches, parseDecimal, round } from "@/lib/utils";
import { useTouchDevice } from "@/lib/hooks/use-touch";

type Filter = "all" | "recipes" | "mine" | FoodCategory;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  foods: Food[];
  /** "Colazione · Giornata tipo" */
  target: string;
  alternativeOf?: string | null;
  /** Items to add (already scaled to the portion). */
  onAdd: (entries: MealEntry[]) => void;
  onFoodCreated: (food: Food) => void;
  /** Opens directly on a form */
  initialView?: "list" | "custom" | "recipe";
}

const fmt = (n: number | null, digits = 0) => (n === null ? "n.d." : n.toLocaleString("it-IT", { maximumFractionDigits: digits }));

export const blankEntry = (): MealEntry => ({
  id: uuid(),
  day: 0,
  slot: "lunch",
  position: 0,
  foodId: null,
  name: "",
  imageUrl: null,
  amount: null,
  unit: null,
  kcal: null,
  protein: null,
  carbs: null,
  fat: null,
  nutritionSource: null,
  notes: null,
  alternative: false,
});

export function entryFromFood(food: Food, amount = food.servingSize): MealEntry {
  return { ...blankEntry(), ...mealFieldsFromFood(food, amount) };
}

/** Food and recipe picker for a meal, with custom foods and new recipes. */
export function FoodPicker({ open, onOpenChange, foods, target, alternativeOf, onAdd, onFoodCreated, initialView = "list" }: Props) {
  const touch = useTouchDevice();
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [view, setView] = React.useState<"list" | "custom" | "recipe">(initialView);
  const [added, setAdded] = React.useState(0);
  const [flash, setFlash] = React.useState<string | null>(null);

  const [prevOpen, setPrevOpen] = React.useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setAdded(0);
      setView(initialView);
    }
  }

  const categories = React.useMemo(() => FOOD_CATEGORIES.filter((c) => c !== "dishes" && foods.some((f) => f.kind === "food" && f.category === c)), [foods]);
  const list = React.useMemo(
    () =>
      foods
        .filter((f) => (filter === "all" ? true : filter === "recipes" ? f.kind === "recipe" : filter === "mine" ? f.isCustom : f.category === filter && f.kind === "food"))
        .filter((f) => matches(`${f.name} ${FOOD_CATEGORY_LABELS[f.category]}`, query))
        .sort((a, b) => a.name.localeCompare(b.name, "it")),
    [foods, filter, query],
  );

  const add = (f: Food) => {
    onAdd([entryFromFood(f)]);
    if (alternativeOf) return onOpenChange(false);
    setAdded((n) => n + 1);
    setFlash(f.id);
    window.setTimeout(() => setFlash((x) => (x === f.id ? null : x)), 900);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-w-2xl flex-col gap-0 overflow-hidden p-0 md:h-[min(800px,calc(100dvh-3rem))]",
          "max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0",
        )}
      >
        {view === "custom" ? (
          <CustomFoodForm
            initialName={query}
            onBack={() => setView("list")}
            onDone={(entry, food) => {
              if (food) onFoodCreated(food);
              onAdd([entry]);
              setQuery("");
              if (alternativeOf || initialView !== "list") onOpenChange(false);
              else {
                setAdded((n) => n + 1);
                setView("list");
              }
            }}
          />
        ) : view === "recipe" ? (
          <RecipeForm
            foods={foods}
            initialName={query}
            onBack={() => setView("list")}
            onDone={(recipe) => {
              onFoodCreated(recipe);
              onAdd([entryFromFood(recipe)]);
              setQuery("");
              if (alternativeOf || initialView !== "list") onOpenChange(false);
              else {
                setAdded((n) => n + 1);
                setView("list");
              }
            }}
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 md:px-5 md:pt-5">
              <div className="pr-10">
                <DialogTitle>{alternativeOf ? "Aggiungi un'alternativa" : "Aggiungi alimenti"}</DialogTitle>
                <DialogDescription className="text-[13px]">
                  {alternativeOf ? `Sarà indicata come “oppure” in ${target}.` : `In ${target}. Poi potrai modificare la quantità.`}
                </DialogDescription>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input autoFocus={!touch} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca alimento o ricetta…" className="h-11 pl-9 text-[16px] md:text-[14px]" aria-label="Cerca alimento o ricetta" type="search" enterKeyHint="search" />
              </div>
              <div className="grid gap-2 min-[480px]:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setView("custom")}
                  className="flex h-11 items-center gap-2.5 rounded-xl border border-dashed border-primary/50 bg-pale px-3 text-left text-[13.5px] font-semibold text-forest outline-none hover:bg-[#dff1fb] focus-visible:ring-[3px] focus-visible:ring-ring/30"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
                    <Plus className="size-4" strokeWidth={2.5} />
                  </span>
                  Aggiungi alimento personalizzato
                </button>
                <button
                  type="button"
                  onClick={() => setView("recipe")}
                  className="flex h-11 items-center gap-2.5 rounded-xl border border-dashed border-primary/50 bg-pale px-3 text-left text-[13.5px] font-semibold text-forest outline-none hover:bg-[#dff1fb] focus-visible:ring-[3px] focus-visible:ring-ring/30"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
                    <Plus className="size-4" strokeWidth={2.5} />
                  </span>
                  Crea nuova ricetta
                </button>
              </div>
              <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 md:-mx-5 md:px-5" role="group" aria-label="Categorie">
                {(
                  [
                    ["all", "Tutti"],
                    ["recipes", "Ricette"],
                    ["mine", "Creati da me"],
                    ...categories.map((c) => [c, FOOD_CATEGORY_LABELS[c]]),
                  ] as [Filter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={filter === key}
                    className={cn("h-8 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition-colors", filter === key ? "border-forest bg-forest text-white" : "border-border bg-card text-foreground/80 hover:bg-muted")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 py-2 md:px-3" aria-label="Alimenti">
              {list.length === 0 && (
                <li className="flex flex-col items-center gap-3 px-6 py-10 text-center text-[13.5px] text-muted-foreground">
                  Nessun alimento trovato.
                  <Button variant="outline" size="sm" onClick={() => setView("custom")}>
                    <Plus /> Crea “{query.trim() || "nuovo alimento"}”
                  </Button>
                </li>
              )}
              {list.map((f) => {
                const justAdded = flash === f.id;
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => add(f)}
                      className={cn("flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/30", justAdded ? "bg-pale" : "hover:bg-muted")}
                    >
                      <Thumb src={f.imageUrl} className="size-12 rounded-xl bg-muted" contain sizes="48px" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[14.5px] font-semibold">{f.name}</span>
                        <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                          {f.kind === "recipe" ? "Ricetta · " : ""}
                          {f.per100.kcal === null ? "calorie non disponibili" : `${fmt(f.per100.kcal)} kcal/100 ${f.unit}`} · porzione {fmt(f.servingSize, 1)} {f.unit}
                        </span>
                        <span className={cn("mt-0.5 inline-block text-[11.5px] font-medium", f.source === "external" ? "text-forest" : "text-muted-foreground")}>{FOOD_SOURCE_LABELS[f.source]}</span>
                      </span>
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-white", justAdded ? "bg-forest" : "bg-primary")} aria-hidden>
                        {justAdded ? <Check className="size-[18px]" /> : <Plus className="size-[18px]" strokeWidth={2.4} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
              <span className="text-[13px] text-muted-foreground" aria-live="polite">
                {added > 0 ? (added === 1 ? "1 alimento aggiunto" : `${added} alimenti aggiunti`) : list.length === 1 ? "1 risultato" : `${list.length} risultati`}
              </span>
              <Button onClick={() => onOpenChange(false)} className="min-w-28">
                Fatto
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FormHeader({ title, description, onBack }: { title: string; description: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:px-4 md:pt-4">
      <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Torna all'elenco">
        <ArrowLeft className="size-5" />
      </Button>
      <div className="min-w-0 pr-10">
        <DialogTitle className="text-[17px]">{title}</DialogTitle>
        <DialogDescription className="text-[12.5px]">{description}</DialogDescription>
      </div>
    </div>
  );
}

const numberOrNull = (v: string, max: number): number | null | "bad" => {
  const n = parseDecimal(v);
  if (n === null) return null;
  if (Number.isNaN(n) || n < 0 || n > max) return "bad";
  return n;
};

/** A food that is not in the library. Values per 100 g are optional and never estimated. */
function CustomFoodForm({ initialName, onBack, onDone }: { initialName: string; onBack: () => void; onDone: (entry: MealEntry, food: Food | null) => void }) {
  const [name, setName] = React.useState(initialName.trim());
  const [amount, setAmount] = React.useState("100");
  const [unit, setUnit] = React.useState<FoodUnit>("g");
  const [values, setValues] = React.useState({ kcal: "", protein: "", carbs: "", fat: "" });
  const [source, setSource] = React.useState("");
  const [category, setCategory] = React.useState<FoodCategory>("other");
  const [image, setImage] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState("");
  const [save, setSave] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Inserisci il nome dell'alimento";
    const qty = parseDecimal(amount);
    if (qty === null || Number.isNaN(qty) || qty <= 0 || qty > 5000) next.amount = "Quantità non valida";
    const per100 = {
      kcal: numberOrNull(values.kcal, 900),
      protein: numberOrNull(values.protein, 100),
      carbs: numberOrNull(values.carbs, 100),
      fat: numberOrNull(values.fat, 100),
    };
    if (Object.values(per100).includes("bad")) next.values = "Controlla i valori: calorie fino a 900, nutrienti fino a 100 g per 100 g.";
    const p = per100 as { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };
    if (!next.values && (p.protein ?? 0) + (p.carbs ?? 0) + (p.fat ?? 0) > 100.5) next.values = "Proteine, carboidrati e grassi superano 100 g ogni 100 g.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const quantity = round(qty!, 1);

    if (save) {
      setBusy(true);
      const res = await saveFoodAction(null, {
        name: name.trim(),
        category,
        imageUrl: image,
        unit,
        servingSize: quantity,
        servingLabel: null,
        per100: p,
        sourceRef: source.trim() || null,
        notes: notes.trim() || null,
      });
      setBusy(false);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`“${res.data.name}” salvato nella tua libreria`);
      onDone({ ...entryFromFood(res.data, quantity), notes: null }, res.data);
      return;
    }
    const scaled = scaleNutrients(p, quantity);
    const any = Object.values(scaled).some((v) => v !== null);
    onDone({ ...blankEntry(), name: name.trim().slice(0, 80), imageUrl: image, amount: quantity, unit, ...scaled, nutritionSource: any ? "manual" : null, notes: notes.trim().slice(0, 300) || null }, null);
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <FormHeader title="Alimento personalizzato" description="Inserisci solo i valori che conosci: quelli mancanti restano “non disponibili”." onBack={onBack} />
      <div className="scrollbar-thin grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-4 md:px-6">
        <Field label="Nome" htmlFor="cf-name" error={errors.name}>
          <Input id="cf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" className="text-[16px] md:text-[14px]" aria-invalid={Boolean(errors.name)} />
        </Field>
        <div className="grid grid-cols-[1fr_110px] gap-3">
          <Field label="Quantità nel pasto" htmlFor="cf-amount" error={errors.amount}>
            <Input id="cf-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-[16px] md:text-[14px]" aria-invalid={Boolean(errors.amount)} />
          </Field>
          <Field label="Unità">
            <Select aria-label="Unità" value={unit} onValueChange={setUnit} options={FOOD_UNITS.map((u) => ({ value: u, label: u }))} />
          </Field>
        </div>
        <fieldset className="rounded-2xl border p-3">
          <legend className="px-1 text-[13px] font-semibold">Valori per 100 {unit} <span className="font-normal text-muted-foreground">(facoltativi)</span></legend>
          <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-4">
            {(
              [
                ["kcal", "Calorie (kcal)"],
                ["protein", "Proteine (g)"],
                ["carbs", "Carboidrati (g)"],
                ["fat", "Grassi (g)"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex flex-col gap-1">
                <span className="text-[12px] text-muted-foreground">{label}</span>
                <Input inputMode="decimal" value={values[k]} placeholder="—" onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} className="h-10 text-center text-[16px] md:text-[14px]" />
              </label>
            ))}
          </div>
          {errors.values ? <p className="mt-2 text-[12.5px] font-medium text-destructive">{errors.values}</p> : <p className="mt-2 text-[12px] text-muted-foreground">Lascia vuoto ciò che non sai: nei totali sarà indicato come non disponibile.</p>}
          <Field label="Fonte dei valori" htmlFor="cf-source" optional className="mt-3" hint="Es. etichetta del prodotto, tabelle CREA. Con una fonte i valori risultano verificati.">
            <Input id="cf-source" value={source} onChange={(e) => setSource(e.target.value)} maxLength={120} className="text-[16px] md:text-[14px]" />
          </Field>
        </fieldset>
        <Field label="Immagine" optional>
          <FoodImagePicker value={image} onChange={setImage} />
        </Field>
        <Field label="Note" htmlFor="cf-notes" optional>
          <Textarea id="cf-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className="text-[16px] md:text-[14px]" />
        </Field>
        <CheckboxField checked={save} onChange={setSave} label="Salva nella mia libreria" hint={save ? "Lo ritroverai nella libreria alimenti." : "Sarà usato solo in questa scheda."} />
        {save && (
          <Field label="Categoria">
            <Select aria-label="Categoria" value={category} onValueChange={setCategory} options={FOOD_CATEGORIES.filter((c) => c !== "dishes").map((c) => ({ value: c, label: FOOD_CATEGORY_LABELS[c] }))} />
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
          Annulla
        </Button>
        <Button type="submit" loading={busy}>
          {!busy && <Plus />} Aggiungi al pasto
        </Button>
      </div>
    </form>
  );
}

/** New recipe from library ingredients. Values are computed from the ingredients, never typed. */
function RecipeForm({ foods, initialName, onBack, onDone }: { foods: Food[]; initialName: string; onBack: () => void; onDone: (recipe: Food) => void }) {
  const ingredientsLib = React.useMemo(() => foods.filter((f) => f.kind === "food"), [foods]);
  const byId = React.useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const [name, setName] = React.useState(initialName.trim());
  const [servings, setServings] = React.useState("1");
  const [items, setItems] = React.useState<{ foodId: string; amount: string }[]>([]);
  const [query, setQuery] = React.useState("");
  const [preparation, setPreparation] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [image, setImage] = React.useState<string | null>("/foods/shallow-pan-of-food.png");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  const results = query.trim() ? ingredientsLib.filter((f) => matches(f.name, query)).slice(0, 8) : [];
  const parsed = items.map((i) => ({ foodId: i.foodId, amount: parseDecimal(i.amount) ?? 0 })).filter((i) => i.amount > 0);
  const portions = Math.max(1, Math.round(Number(servings) || 1));
  const computed = parsed.length ? computeRecipe(parsed, byId, portions) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Inserisci il nome della ricetta";
    if (parsed.length === 0) next.items = "Aggiungi almeno un ingrediente con la quantità";
    if (items.some((i) => {
      const n = parseDecimal(i.amount);
      return n === null || Number.isNaN(n) || n <= 0 || n > 5000;
    })) next.items = "Controlla le quantità degli ingredienti";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const res = await saveRecipeAction(null, {
      name: name.trim(),
      category: "dishes",
      imageUrl: image,
      servings: portions,
      servingLabel: null,
      ingredients: parsed,
      preparation: preparation.trim() || null,
      notes: notes.trim() || null,
    });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Ricetta “${res.data.name}” salvata nella libreria e aggiunta al pasto`);
    onDone(res.data);
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <FormHeader title="Nuova ricetta" description="I valori sono calcolati dagli ingredienti della libreria. La ricetta viene salvata nella libreria." onBack={onBack} />
      <div className="scrollbar-thin grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-4 md:px-6">
        <Field label="Nome della ricetta" htmlFor="rf-name" error={errors.name}>
          <Input id="rf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" className="text-[16px] md:text-[14px]" />
        </Field>
        <div className="rounded-2xl border p-3">
          <div className="mb-2 text-[13px] font-semibold">Ingredienti</div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca un ingrediente…" className="pl-9 text-[16px] md:text-[14px]" aria-label="Cerca un ingrediente" />
          </div>
          {results.length > 0 && (
            <ul className="mt-1 rounded-xl border p-1">
              {results.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13.5px] hover:bg-muted"
                    onClick={() => {
                      setItems((list) => [...list, { foodId: f.id, amount: String(f.servingSize).replace(".", ",") }]);
                      setQuery("");
                    }}
                  >
                    <Thumb src={f.imageUrl} className="size-8 rounded-lg" contain sizes="32px" />
                    <span className="flex-1 truncate">{f.name}</span>
                    <Plus className="size-4 text-forest" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ul className="mt-2 flex flex-col gap-1.5">
            {items.map((it, i) => {
              const f = byId.get(it.foodId);
              return (
                <li key={`${it.foodId}-${i}`} className="flex items-center gap-2">
                  <Thumb src={f?.imageUrl} className="size-9 rounded-lg" contain sizes="36px" />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{f?.name}</span>
                  <Input
                    aria-label={`Quantità di ${f?.name}`}
                    inputMode="decimal"
                    value={it.amount}
                    onChange={(e) => setItems((list) => list.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))}
                    className="h-9 w-20 text-right text-[16px] md:text-[14px]"
                  />
                  <span className="w-6 text-[12.5px] text-muted-foreground">{f?.unit}</span>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setItems((list) => list.filter((_, k) => k !== i))} aria-label={`Rimuovi ${f?.name}`}>
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
          {errors.items && <p className="mt-2 text-[12.5px] font-medium text-destructive">{errors.items}</p>}
          {computed && (
            <p className="mt-2 rounded-xl bg-muted px-3 py-2 text-[12.5px] text-muted-foreground">
              Per porzione ({fmt(computed.servingSize, 1)} g): {fmt(computed.perServing.kcal)} kcal · P {fmt(computed.perServing.protein, 1)} g · C {fmt(computed.perServing.carbs, 1)} g · G {fmt(computed.perServing.fat, 1)} g
              {Object.values(computed.perServing).some((v) => v === null) && " · alcuni valori non disponibili"}
            </p>
          )}
        </div>
        <Field label="Porzioni" htmlFor="rf-servings">
          <Input id="rf-servings" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value.replace(/\D/g, "").slice(0, 2))} className="w-24 text-[16px] md:text-[14px]" />
        </Field>
        <Field label="Preparazione" htmlFor="rf-prep" optional>
          <Textarea id="rf-prep" rows={3} value={preparation} onChange={(e) => setPreparation(e.target.value)} maxLength={2000} className="text-[16px] md:text-[14px]" />
        </Field>
        <Field label="Immagine" optional>
          <FoodImagePicker value={image} onChange={setImage} />
        </Field>
        <Field label="Note" htmlFor="rf-notes" optional>
          <Textarea id="rf-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={600} className="text-[16px] md:text-[14px]" />
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
          Annulla
        </Button>
        <Button type="submit" loading={busy}>
          {!busy && <ChefHat />} Salva e aggiungi
        </Button>
      </div>
    </form>
  );
}
