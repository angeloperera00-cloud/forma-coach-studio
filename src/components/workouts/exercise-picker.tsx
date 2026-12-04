"use client";

import * as React from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, Plus, Search, Star } from "lucide-react";
import type { Exercise } from "@/lib/domain/types";
import {
  EQUIPMENT,
  EQUIPMENT_LABELS,
  EXERCISE_CATEGORIES,
  MUSCLE_LABELS,
  SIMPLE_MUSCLE_CHOICES,
  exerciseInCategory,
  type Equipment,
  type ExerciseCategory,
  type MuscleGroup,
} from "@/lib/domain/constants";
import { createExerciseAction } from "@/lib/actions/library";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/overlays";
import { CheckboxField, Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/menus";
import { Button } from "@/components/ui/button";
import { Thumb } from "@/components/common/basics";
import { ImageUpload } from "@/components/common/image-upload";
import { cn, matches } from "@/lib/utils";
import { useTouchDevice } from "@/lib/hooks/use-touch";

type Filter = "all" | "favorites" | ExerciseCategory;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercises: Exercise[];
  favorites: Set<string>;
  onToggleFavorite: (id: string, on: boolean) => void;
  /** Adds (or, in replace mode, replaces with) the exercise. */
  onPick: (exercise: Exercise) => void;
  /** A custom exercise was created: it must be usable in the sheet right away. */
  onCreated: (exercise: Exercise) => void;
  usedIds: Set<string>;
  dayLabel: string;
  replaceMode?: boolean;
}

/** Full exercise picker: search, categories, equipment, favourites and custom exercises. */
export function ExercisePicker({ open, onOpenChange, exercises, favorites, onToggleFavorite, onPick, onCreated, usedIds, dayLabel, replaceMode }: Props) {
  const touch = useTouchDevice();
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [equipment, setEquipment] = React.useState<Equipment | "all">("all");
  const [flash, setFlash] = React.useState<string | null>(null);
  const [added, setAdded] = React.useState(0);
  const [view, setView] = React.useState<"list" | "custom">("list");

  const [prevOpen, setPrevOpen] = React.useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setAdded(0);
      setView("list");
    }
  }

  const library = React.useMemo(() => exercises.filter((e) => !e.hidden), [exercises]);
  const list = React.useMemo(() => {
    const filtered = library.filter(
      (e) =>
        (filter === "all" || (filter === "favorites" ? favorites.has(e.id) : exerciseInCategory(e, filter))) &&
        (equipment === "all" || e.equipment === equipment) &&
        matches(`${e.name} ${e.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(" ")} ${EQUIPMENT_LABELS[e.equipment]}`, query),
    );
    // Favourites first, then alphabetical.
    return filtered.sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)) || a.name.localeCompare(b.name, "it"));
  }, [library, filter, equipment, query, favorites]);

  const pick = (e: Exercise) => {
    onPick(e);
    if (replaceMode) return onOpenChange(false);
    setAdded((n) => n + 1);
    setFlash(e.id);
    window.setTimeout(() => setFlash((f) => (f === e.id ? null : f)), 900);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-w-2xl flex-col gap-0 overflow-hidden p-0 md:h-[min(780px,calc(100dvh-3rem))]",
          "max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0",
        )}
      >
        {view === "custom" ? (
          <CustomExerciseForm
            onBack={() => setView("list")}
            initialName={query}
            onCreated={(ex) => {
              onCreated(ex);
              setQuery("");
              if (replaceMode) onOpenChange(false);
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
                <DialogTitle>{replaceMode ? "Sostituisci esercizio" : "Aggiungi esercizi"}</DialogTitle>
                <DialogDescription className="text-[13px]">
                  {replaceMode ? "Scegli il nuovo esercizio: serie, ripetizioni e note restano uguali." : `Tocca un esercizio per aggiungerlo a ${dayLabel}. Puoi aggiungerne quanti vuoi.`}
                </DialogDescription>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  autoFocus={!touch}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cerca esercizio…"
                  className="h-11 pl-9 text-[16px] md:text-[14px]"
                  aria-label="Cerca esercizio"
                  type="search"
                  enterKeyHint="search"
                />
              </div>
              <button
                type="button"
                onClick={() => setView("custom")}
                className="flex h-11 items-center gap-2.5 rounded-xl border border-dashed border-primary/50 bg-pale px-3 text-left text-[14px] font-semibold text-forest outline-none hover:bg-[#dff1fb] focus-visible:ring-[3px] focus-visible:ring-ring/30"
              >
                <span className="grid size-7 place-items-center rounded-full bg-primary text-white">
                  <Plus className="size-4" strokeWidth={2.5} />
                </span>
                Aggiungi esercizio personalizzato
              </button>
              <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 md:-mx-5 md:px-5" role="group" aria-label="Categorie">
                <Chip active={filter === "all"} onClick={() => setFilter("all")}>
                  Tutti
                </Chip>
                <Chip active={filter === "favorites"} onClick={() => setFilter("favorites")}>
                  <Star className="size-3.5" aria-hidden /> Preferiti
                </Chip>
                {EXERCISE_CATEGORIES.map((c) => (
                  <Chip key={c.key} active={filter === c.key} onClick={() => setFilter(c.key)}>
                    {c.label}
                  </Chip>
                ))}
              </div>
              <Select
                aria-label="Attrezzatura"
                value={equipment}
                onValueChange={setEquipment}
                className="h-10 text-[13.5px]"
                options={[{ value: "all", label: "Tutta l'attrezzatura" }, ...EQUIPMENT.map((e) => ({ value: e, label: EQUIPMENT_LABELS[e] }))]}
              />
            </div>

            <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 py-2 md:px-3" aria-label="Esercizi">
              {list.length === 0 && (
                <li className="flex flex-col items-center gap-3 px-6 py-10 text-center text-[13.5px] text-muted-foreground">
                  {filter === "favorites" ? "Nessun preferito: tocca la stella accanto a un esercizio per aggiungerlo." : "Nessun esercizio trovato."}
                  <Button variant="outline" size="sm" onClick={() => setView("custom")}>
                    <Plus /> Crea “{query.trim() || "nuovo esercizio"}”
                  </Button>
                </li>
              )}
              {list.map((e) => {
                const fav = favorites.has(e.id);
                const justAdded = flash === e.id;
                return (
                  <li key={e.id} className={cn("flex items-center gap-1 rounded-2xl pr-1 transition-colors", justAdded ? "bg-pale" : "hover:bg-muted")}>
                    <button type="button" onClick={() => pick(e)} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
                      <Thumb src={e.imageUrls[0]} className="size-14 rounded-xl" sizes="56px" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[14.5px] font-semibold">{e.name}</span>
                        <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                          {e.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(", ")} · {EQUIPMENT_LABELS[e.equipment]}
                          {usedIds.has(e.id) && !replaceMode ? " · già nel giorno" : ""}
                        </span>
                      </span>
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-white", justAdded ? "bg-forest" : "bg-primary")} aria-hidden>
                        {justAdded ? <Check className="size-[18px]" /> : <Plus className="size-[18px]" strokeWidth={2.4} />}
                      </span>
                      <span className="sr-only">{replaceMode ? "Sostituisci con" : "Aggiungi"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(e.id, !fav)}
                      aria-pressed={fav}
                      aria-label={fav ? `Togli ${e.name} dai preferiti` : `Aggiungi ${e.name} ai preferiti`}
                      className="grid size-10 shrink-0 place-items-center rounded-full outline-none hover:bg-card focus-visible:ring-[3px] focus-visible:ring-ring/30"
                    >
                      <Star className={cn("size-[18px]", fav ? "fill-[#f5b301] text-[#f5b301]" : "text-muted-foreground")} />
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
              <span className="text-[13px] text-muted-foreground" aria-live="polite">
                {added > 0 ? (added === 1 ? "1 esercizio aggiunto" : `${added} esercizi aggiunti`) : list.length === 1 ? "1 esercizio" : `${list.length} esercizi`}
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

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
        active ? "border-forest bg-forest text-white" : "border-border bg-card text-foreground/80 hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/** Form for an exercise that is not in the library. */
function CustomExerciseForm({ onBack, onCreated, initialName }: { onBack: () => void; onCreated: (e: Exercise) => void; initialName: string }) {
  const [name, setName] = React.useState(initialName.trim());
  const [muscle, setMuscle] = React.useState<MuscleGroup>("chest");
  const [equipment, setEquipment] = React.useState<Equipment>("bodyweight");
  const [image, setImage] = React.useState<string | null>(null);
  const [description, setDescription] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [save, setSave] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) return setError("Inserisci il nome dell'esercizio");
    setBusy(true);
    const steps = description
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)
      .map((s) => s.slice(0, 400));
    const res = await createExerciseAction({
      name: name.trim(),
      primaryMuscles: [muscle],
      secondaryMuscles: [],
      equipment,
      difficulty: "intermediate",
      instructions: steps,
      imageUrls: image ? [image] : [],
      notes: notes.trim() || null,
      hidden: !save,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.fieldErrors?.name ?? res.error);
      toast.error(res.error);
      return;
    }
    toast.success(save ? `“${res.data.name}” aggiunto alla scheda e alla tua libreria` : `“${res.data.name}” aggiunto alla scheda`);
    onCreated(res.data);
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <div className="flex items-center gap-2 border-b px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:px-4 md:pt-4">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Torna alla libreria">
          <ArrowLeft className="size-5" />
        </Button>
        <div className="min-w-0 pr-10">
          <DialogTitle className="text-[17px]">Esercizio personalizzato</DialogTitle>
          <DialogDescription className="text-[12.5px]">Viene aggiunto subito alla scheda.</DialogDescription>
        </div>
      </div>
      <div className="scrollbar-thin grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-4 md:px-6">
        <Field label="Nome" htmlFor="cx-name" error={error ?? undefined}>
          <Input id="cx-name" value={name} onChange={(e) => (setName(e.target.value), setError(null))} maxLength={80} autoComplete="off" aria-invalid={Boolean(error)} className="text-[16px] md:text-[14px]" />
        </Field>
        <div className="grid gap-4 min-[480px]:grid-cols-2">
          <Field label="Gruppo muscolare">
            <Select aria-label="Gruppo muscolare" value={muscle} onValueChange={setMuscle} options={SIMPLE_MUSCLE_CHOICES} />
          </Field>
          <Field label="Attrezzatura">
            <Select aria-label="Attrezzatura" value={equipment} onValueChange={setEquipment} options={EQUIPMENT.map((e) => ({ value: e, label: EQUIPMENT_LABELS[e] }))} />
          </Field>
        </div>
        <Field label="Immagine" optional>
          <ImageUpload value={image} onChange={setImage} folder="exercises" label="Carica immagine" />
        </Field>
        <Field label="Descrizione" htmlFor="cx-desc" optional hint="Come si esegue: un passaggio per riga.">
          <Textarea id="cx-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} className="text-[16px] md:text-[14px]" />
        </Field>
        <Field label="Note" htmlFor="cx-notes" optional>
          <Textarea id="cx-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={600} className="text-[16px] md:text-[14px]" />
        </Field>
        <CheckboxField checked={save} onChange={setSave} label="Salva nella mia libreria" hint={save ? "Lo ritroverai nella libreria esercizi per le prossime schede." : "Sarà usato solo in questa scheda."} />
      </div>
      <div className="flex justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
          Annulla
        </Button>
        <Button type="submit" loading={busy}>
          {!busy && <Plus />} Aggiungi alla scheda
        </Button>
      </div>
    </form>
  );
}
