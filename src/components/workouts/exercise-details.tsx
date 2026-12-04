"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, ImageDown, Link2, Minus, Plus, Replace, Trash2, Unlink } from "lucide-react";
import type { Exercise, WorkoutExercise } from "@/lib/domain/types";
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from "@/lib/domain/constants";
import { supersetKind, type SupersetInfo } from "@/lib/domain/workout";
import { Thumb } from "@/components/common/basics";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import type { ExercisePatch } from "./use-workout-editor";

interface Props {
  item: WorkoutExercise;
  exercise: Exercise | undefined;
  index: number;
  total: number;
  superset: SupersetInfo | undefined;
  onChange: (patch: ExercisePatch) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMove: (dir: -1 | 1) => void;
  onReplace: () => void;
  onLinkNext: () => void;
  onUnlink: () => void;
  onShareImage?: () => void;
  className?: string;
}

const parseNumber = (raw: string) => {
  const v = raw.trim().replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

const it = (n: number, digits = 1) => n.toLocaleString("it-IT", { maximumFractionDigits: digits });

/** Text box for a number: shows Italian decimals, commits only valid values, reverts on blur if invalid. */
function NumberInput({
  value,
  onCommit,
  min,
  max,
  digits = 1,
  integer,
  allowEmpty = true,
  id,
  suffix,
  placeholder,
  invalidText,
  className,
  ...rest
}: {
  value: number | null;
  onCommit: (n: number | null) => void;
  min: number;
  max: number;
  digits?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  id: string;
  suffix?: string;
  placeholder?: string;
  invalidText: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const shown = value === null ? "" : it(value, digits);
  const [draft, setDraft] = React.useState(shown);
  const [error, setError] = React.useState(false);
  const [prev, setPrev] = React.useState(shown);
  if (prev !== shown) {
    setPrev(shown);
    setDraft(shown);
  }
  const valid = (n: number | null) => (n === null ? allowEmpty : !Number.isNaN(n) && n >= min && n <= max && (!integer || Number.isInteger(n)));
  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        inputMode={integer ? "numeric" : "decimal"}
        autoComplete="off"
        value={draft}
        placeholder={placeholder}
        aria-invalid={error || undefined}
        aria-label={rest["aria-label"]}
        aria-describedby={rest["aria-describedby"]}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = parseNumber(e.target.value);
          const ok = valid(n);
          setError(!ok);
          if (ok) onCommit(n);
        }}
        onBlur={() => {
          if (error) {
            setDraft(shown);
            setError(false);
          }
        }}
        className={cn("h-11 text-[16px] font-semibold tabular md:text-[15px]", suffix && "pr-12")}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted-foreground">{suffix}</span>}
      {error && (
        <p className="mt-1 text-[12px] font-medium text-destructive" role="alert">
          {invalidText}
        </p>
      )}
    </div>
  );
}

function Label({ htmlFor, children, hint }: { htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium text-muted-foreground">
      <span>{children}</span>
      {hint && <span className="text-[11.5px] font-normal text-muted-foreground/80">{hint}</span>}
    </label>
  );
}

export function ExerciseDetails({ item, exercise, index, total, superset, onChange, onRemove, onDuplicate, onMove, onReplace, onLinkNext, onUnlink, onShareImage, className }: Props) {
  const uid = item.id.slice(0, 8);
  const [restUnit, setRestUnit] = React.useState<"sec" | "min">(item.restSeconds >= 120 && item.restSeconds % 30 === 0 ? "min" : "sec");
  const [reps, setReps] = React.useState(item.reps);
  const [prevReps, setPrevReps] = React.useState(item.reps);
  if (prevReps !== item.reps) {
    setPrevReps(item.reps);
    setReps(item.reps);
  }
  const hasAdvanced = item.supersetId !== null || item.rpe !== null || item.rir !== null || Boolean(item.tempo);
  const [advanced, setAdvanced] = React.useState(hasAdvanced);

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-start gap-3">
        <Thumb src={exercise?.imageUrls[0]} className="size-[72px] rounded-2xl" sizes="72px" />
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-[17px] leading-tight font-semibold tracking-tight">{exercise?.name ?? "Esercizio"}</h3>
          <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">
            {exercise ? `${exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(", ")} · ${EQUIPMENT_LABELS[exercise.equipment]}` : ""}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Esercizio {index + 1} di {total}
            {superset && ` · ${supersetKind(superset.size)} ${superset.label}${superset.index}`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`sets-${uid}`}>Serie</Label>
          <div className="flex h-11 items-center rounded-xl border border-input bg-card">
            <button type="button" className="grid h-full w-11 place-items-center rounded-l-xl text-forest hover:bg-muted disabled:opacity-40" onClick={() => onChange({ sets: Math.max(1, item.sets - 1) })} disabled={item.sets <= 1} aria-label="Una serie in meno">
              <Minus className="size-4" />
            </button>
            <input
              id={`sets-${uid}`}
              inputMode="numeric"
              value={item.sets}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/\D/g, ""));
                if (n >= 1 && n <= 20) onChange({ sets: n });
              }}
              className="h-full w-full min-w-0 bg-transparent text-center text-[16px] font-semibold tabular outline-none"
            />
            <button type="button" className="grid h-full w-11 place-items-center rounded-r-xl text-forest hover:bg-muted disabled:opacity-40" onClick={() => onChange({ sets: Math.min(20, item.sets + 1) })} disabled={item.sets >= 20} aria-label="Una serie in più">
              <Plus className="size-4" />
            </button>
          </div>
        </div>
        <div>
          <Label htmlFor={`reps-${uid}`}>Ripetizioni</Label>
          <Input
            id={`reps-${uid}`}
            value={reps}
            maxLength={12}
            autoComplete="off"
            placeholder="10 o 8-12"
            onChange={(e) => {
              setReps(e.target.value);
              if (e.target.value.trim()) onChange({ reps: e.target.value });
            }}
            onBlur={() => !reps.trim() && setReps(item.reps)}
            className="h-11 text-[16px] font-semibold md:text-[15px]"
          />
        </div>
        <div>
          <Label htmlFor={`kg-${uid}`}>Carico</Label>
          <NumberInput id={`kg-${uid}`} value={item.weightKg} onCommit={(n) => onChange({ weightKg: n })} min={0} max={1000} digits={2} suffix="kg" placeholder="—" invalidText="Da 0 a 1000 kg" />
        </div>
        <div>
          <Label htmlFor={`rest-${uid}`}>Recupero</Label>
          <div className="flex gap-1.5">
            <NumberInput
              id={`rest-${uid}`}
              className="min-w-0 flex-1"
              value={restUnit === "min" ? Math.round((item.restSeconds / 60) * 100) / 100 : item.restSeconds}
              onCommit={(n) => onChange({ restSeconds: Math.round((n ?? 0) * (restUnit === "min" ? 60 : 1)) })}
              min={0}
              max={restUnit === "min" ? 15 : 900}
              digits={2}
              integer={restUnit === "sec"}
              allowEmpty={false}
              invalidText={restUnit === "min" ? "Da 0 a 15 minuti" : "Da 0 a 900 secondi"}
            />
          </div>
          <Segmented
            aria-label="Unità del recupero"
            size="sm"
            className="mt-1.5"
            value={restUnit}
            onValueChange={setRestUnit}
            options={[
              { value: "sec", label: "secondi" },
              { value: "min", label: "minuti" },
            ]}
          />
        </div>
      </div>

      <div>
        <Label htmlFor={`notes-${uid}`} hint={`${(item.notes ?? "").length}/300`}>
          Istruzioni per il cliente
        </Label>
        <Textarea
          id={`notes-${uid}`}
          rows={3}
          maxLength={300}
          value={item.notes ?? ""}
          placeholder="Es. scendi lento, schiena dritta, ultima serie a cedimento"
          onChange={(e) => onChange({ notes: e.target.value || null })}
          className="text-[16px] md:text-[14px]"
        />
      </div>

      <div className="rounded-2xl border">
        <button type="button" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-[14px] font-semibold">
          Opzioni avanzate
          <span className="flex items-center gap-2 text-[12px] font-normal text-muted-foreground">
            {hasAdvanced && !advanced && "in uso"}
            <ChevronDown className={cn("size-4 transition-transform", advanced && "rotate-180")} />
          </span>
        </button>
        {advanced && (
          <div className="grid gap-4 border-t px-4 pt-3 pb-4">
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">Superset o circuito</p>
              <p className="mb-2 text-[12.5px] leading-snug text-muted-foreground">
                Collega esercizi consecutivi da eseguire uno dopo l&apos;altro senza pausa: 2 esercizi = superset, 3 o più = circuito.
              </p>
              <div className="flex flex-wrap gap-2">
                {index < total - 1 && (
                  <Button type="button" variant="outline" size="sm" onClick={onLinkNext}>
                    <Link2 /> Collega al successivo
                  </Button>
                )}
                {item.supersetId && (
                  <Button type="button" variant="outline" size="sm" onClick={onUnlink}>
                    <Unlink /> Scollega
                  </Button>
                )}
                {index === total - 1 && !item.supersetId && <span className="text-[12.5px] text-muted-foreground">È l&apos;ultimo esercizio del giorno.</span>}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label htmlFor={`rpe-${uid}`}>RPE</Label>
                <NumberInput id={`rpe-${uid}`} value={item.rpe} onCommit={(n) => onChange({ rpe: n !== null ? Math.round(n * 2) / 2 : null })} min={1} max={10} digits={1} placeholder="1–10" invalidText="Da 1 a 10" />
              </div>
              <div>
                <Label htmlFor={`rir-${uid}`}>RIR</Label>
                <NumberInput id={`rir-${uid}`} value={item.rir} onCommit={(n) => onChange({ rir: n })} min={0} max={10} integer placeholder="0–10" invalidText="Da 0 a 10" />
              </div>
              <div>
                <Label htmlFor={`tempo-${uid}`}>Tempo</Label>
                <Input id={`tempo-${uid}`} value={item.tempo ?? ""} maxLength={16} placeholder="3-1-1" autoComplete="off" onChange={(e) => onChange({ tempo: e.target.value || null })} className="h-11 text-[16px] md:text-[15px]" />
              </div>
            </div>
            <p className="-mt-2 text-[12px] leading-snug text-muted-foreground">RPE = fatica percepita (10 = massimo). RIR = ripetizioni rimaste nel serbatoio. Tempo = discesa-pausa-salita in secondi.</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
        <Button type="button" variant="outline" onClick={() => onMove(-1)} disabled={index === 0}>
          <ArrowUp /> Su
        </Button>
        <Button type="button" variant="outline" onClick={() => onMove(1)} disabled={index === total - 1}>
          <ArrowDown /> Giù
        </Button>
        <Button type="button" variant="outline" onClick={onDuplicate}>
          <Copy /> Duplica
        </Button>
        <Button type="button" variant="outline" onClick={onReplace}>
          <Replace /> Sostituisci
        </Button>
        {onShareImage && (
          <Button type="button" variant="outline" onClick={onShareImage}>
            <ImageDown /> Immagine
          </Button>
        )}
        <Button type="button" variant="destructive-ghost" onClick={onRemove}>
          <Trash2 /> Elimina
        </Button>
      </div>
    </div>
  );
}
