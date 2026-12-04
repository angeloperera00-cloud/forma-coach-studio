"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Copy,
  Eye,
  FilePlus2,
  GripVertical,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
  } from "lucide-react";
import type { ClientOption, Exercise, WorkoutDay, WorkoutPlan } from "@/lib/domain/types";
import { MAX_DAYS } from "@/lib/domain/constants";
import { dayLabel, prescription, supersetInfo, supersetKind, type SupersetInfo } from "@/lib/domain/workout";
import { deleteWorkoutPlanAction, duplicateWorkoutPlanAction, saveWorkoutPlanAction } from "@/lib/actions/workouts";
import { toggleFavoriteExerciseAction } from "@/lib/actions/library";
import { workoutImageParts } from "@/lib/export/parts";
import { DEFAULT_SHARE_MESSAGE } from "@/lib/whatsapp";
import { uuid } from "@/lib/id";
import { cn } from "@/lib/utils";
import { Topbar } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menus";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/overlays";
import { ClientPicker } from "@/components/common/client-picker";
import { Thumb } from "@/components/common/basics";
import { useConfirm } from "@/components/common/confirm";
import { QuickClientDialog } from "@/components/clients/quick-client-dialog";
import { SaveIndicator, clearDraft, readDraft, useAutosave } from "@/components/editor/autosave";
import { useUndoShortcuts } from "@/components/editor/use-history";
import { DuplicateDialog, StatusPill, StepLabel, TemplateStrip, useSaveBeforeLeave } from "@/components/editor/editor-ui";
import { ShareDialog } from "@/components/share/share-dialog";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { ExercisePicker } from "./exercise-picker";
import { ExerciseDetails } from "./exercise-details";
import { WorkoutPreview } from "./workout-preview";
import { contentSnapshot, toWorkoutInput, useWorkoutEditor, type Defaults, type ExercisePatch } from "./use-workout-editor";

export interface TemplateOption {
  id: string;
  name: string;
  clientName: string | null;
  days: number;
  exercises: number;
}

interface Props {
  initialPlan: WorkoutPlan;
  isNew: boolean;
  exercises: Exercise[];
  clients: ClientOption[];
  defaults: Defaults;
  favorites: string[];
  shareMessage: string | null;
  templates: TemplateOption[];
}

const DEFAULT_NAME = "Nuova scheda";
const autoName = (c: ClientOption | null | undefined) => (c ? `Scheda ${c.firstName}` : DEFAULT_NAME);

export function WorkoutEditor({ initialPlan, isNew: initiallyNew, exercises: initialExercises, clients: clientProps, defaults, favorites: initialFavorites, shareMessage, templates }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const { state, dispatch, days, day, exercise, canUndo, canRedo, undo, redo } = useWorkoutEditor(initialPlan);
  const { plan } = state;

  const [isNew, setIsNew] = React.useState(initiallyNew);
  const [extraExercises, setExtraExercises] = React.useState<Exercise[]>([]);
  const [extraClients, setExtraClients] = React.useState<ClientOption[]>([]);
  const [favorites, setFavorites] = React.useState(() => new Set(initialFavorites));
  const [picker, setPicker] = React.useState<{ open: boolean; replace: string | null }>({ open: false, replace: null });
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [preview, setPreview] = React.useState(false);
  const [share, setShare] = React.useState<{ open: boolean; exerciseId: string | null }>({ open: false, exerciseId: null });
  const [quickClient, setQuickClient] = React.useState<{ open: boolean; name: string }>({ open: false, name: "" });
  const [duplicateFor, setDuplicateFor] = React.useState(false);
  const [busy, setBusy] = React.useState<null | "duplicate" | "delete" | "save">(null);
  const dayNameRef = React.useRef<HTMLInputElement>(null);

  const exercises = React.useMemo(() => {
    const map = new Map(initialExercises.map((e) => [e.id, e]));
    for (const e of extraExercises) if (!map.has(e.id)) map.set(e.id, e);
    return [...map.values()];
  }, [initialExercises, extraExercises]);
  const byId = React.useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const clients = React.useMemo(() => [...clientProps, ...extraClients.filter((c) => !clientProps.some((p) => p.id === c.id))], [clientProps, extraClients]);
  const client = clients.find((c) => c.id === plan.clientId) ?? null;
  const clientName = client ? `${client.firstName} ${client.lastName}` : null;
  const items = React.useMemo(() => day?.exercises ?? [], [day]);
  const supersets = React.useMemo(() => supersetInfo(items), [items]);
  const usedIds = React.useMemo(() => new Set(items.map((e) => e.exerciseId)), [items]);
  const dayIndex = day ? days.findIndex((d) => d.id === day.id) : -1;
  const currentDayLabel = day ? dayLabel(day, dayIndex) : "Giorno 1";

  /* ------------------------------ saving ------------------------------ */
  const autosave = useAutosave({
    kind: "workout",
    id: plan.id,
    value: plan,
    snapshot: contentSnapshot,
    initialSaved: initiallyNew ? null : contentSnapshot(initialPlan),
    // A new sheet is saved as soon as the coach changes something (not just by opening the page).
    enabled: !isNew || canUndo,
    save: async (p) => {
      const res = await saveWorkoutPlanAction(toWorkoutInput(p));
      return res.ok ? { ok: true, value: res.data } : { ok: false, error: res.error };
    },
    onSaved: (saved) => {
      dispatch({ type: "server-saved", plan: saved });
      if (isNew) {
        setIsNew(false);
        // Same page, now a saved sheet: drop "?new=1" without reloading (router-aware).
        window.history.replaceState(null, "", `/workouts/${saved.id}`);
      }
    },
  });

  // Draft recovery after a refresh/crash (changes that never reached the server).
  React.useEffect(() => {
    const draft = readDraft<WorkoutPlan>("workout", initialPlan.id);
    if (!draft || contentSnapshot(draft.value) === contentSnapshot(initialPlan)) {
      if (draft) clearDraft("workout", initialPlan.id);
      return;
    }
    const stale = !initiallyNew && draft.base !== null && draft.base !== initialPlan.updatedAt;
    if (stale) {
      toast("C'è una bozza non salvata di questa scheda", {
        description: "La scheda è stata modificata dopo. Vuoi recuperare comunque la bozza?",
        duration: 20_000,
        action: { label: "Recupera", onClick: () => (dispatch({ type: "replace-plan", plan: draft.value }), autosave.markRecovered()) },
        cancel: { label: "Ignora", onClick: () => clearDraft("workout", initialPlan.id) },
      });
      return;
    }
    dispatch({ type: "replace-plan", plan: draft.value });
    autosave.markRecovered();
    toast.success("Bozza recuperata.", { description: "Le modifiche non salvate sono state ripristinate.", action: { label: "Annulla", onClick: () => undo() } });
    // Only once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useUndoShortcuts(undo, redo);
  const leaveDialog = useSaveBeforeLeave(autosave.dirty && (!isNew || canUndo), autosave.saveNow);

  const saveNow = async () => {
    setBusy("save");
    const saved = await autosave.saveNow();
    setBusy(null);
    if (saved) toast.success("Tutte le modifiche sono state salvate.");
    return Boolean(saved);
  };

  const ensureSaved = async () => Boolean(await autosave.saveNow());

  /* ------------------------------ exercises ------------------------------ */
  const addExercise = (e: Exercise) => {
    if (picker.replace) {
      dispatch({ type: "update-exercise", id: picker.replace, patch: { exerciseId: e.id } });
      toast.success(`Sostituito con ${e.name}`);
      setPicker({ open: false, replace: null });
      return;
    }
    dispatch({ type: "add-exercise", exerciseId: e.id, defaults, newId: uuid() });
  };

  const onCustomCreated = (e: Exercise) => {
    setExtraExercises((list) => [...list, e]);
    addExercise(e);
  };

  const toggleFavorite = async (id: string, on: boolean) => {
    const apply = (add: boolean) =>
      setFavorites((s) => {
        const next = new Set(s);
        if (add) next.add(id);
        else next.delete(id);
        return next;
      });
    apply(on);
    const res = await toggleFavoriteExerciseAction(id, on);
    if (!res.ok) {
      toast.error(res.error);
      apply(!on);
    }
  };

  const removeExercise = (id: string) => {
    const name = byId.get(items.find((e) => e.id === id)?.exerciseId ?? "")?.name ?? "Esercizio";
    dispatch({ type: "remove-exercise", id });
    toast(`${name} eliminato`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  const moveExercise = (id: string, dir: -1 | 1) => {
    const i = items.findIndex((e) => e.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length) return;
    dispatch({ type: "move-exercise", from: i, to: j });
  };

  const openExercise = (id: string) => {
    dispatch({ type: "select-exercise", id });
    if (!isDesktop) setDetailsOpen(true);
  };

  /* -------------------------------- days -------------------------------- */
  const addDay = () => {
    if (days.length >= MAX_DAYS) return void toast.error("Puoi creare al massimo 7 giorni di allenamento.");
    dispatch({ type: "add-day", id: uuid() });
    window.setTimeout(() => dayNameRef.current?.focus(), 60);
  };

  const removeDay = async (d: WorkoutDay) => {
    const label = dayLabel(d, days.findIndex((x) => x.id === d.id));
    if (
      d.exercises.length > 0 &&
      !(await confirm({
        title: `Eliminare ${label}?`,
        description: `${d.exercises.length === 1 ? "1 esercizio verrà eliminato" : `${d.exercises.length} esercizi verranno eliminati`} insieme al giorno. Potrai comunque annullare.`,
        confirmLabel: "Elimina giorno",
        destructive: true,
      }))
    )
      return;
    dispatch({ type: "remove-day", id: d.id });
    toast(`${label} eliminato`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  const duplicateDay = (d: WorkoutDay) => {
    if (days.length >= MAX_DAYS) return void toast.error("Puoi creare al massimo 7 giorni di allenamento.");
    dispatch({ type: "duplicate-day", id: d.id, newId: uuid() });
    toast.success("Giorno duplicato");
  };

  /* ------------------------------ plan actions ------------------------------ */
  const duplicateForClient = async (clientId: string | null) => {
    if (!(await ensureSaved())) return void toast.error("Salva la scheda prima di duplicarla.");
    setBusy("duplicate");
    const res = await duplicateWorkoutPlanAction(plan.id, clientId);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setDuplicateFor(false);
    toast.success("Scheda duplicata: ora stai modificando la copia.");
    router.push(`/workouts/${res.data.id}`);
  };

  const startFromThis = async () => {
    if (!(await ensureSaved())) return void toast.error("Salva la scheda prima di usarla come modello.");
    router.push(`/workouts/new?from=${plan.id}`);
  };

  const deletePlan = async () => {
    if (!(await confirm({ title: `Eliminare “${plan.name || "questa scheda"}”?`, description: "La scheda verrà eliminata definitivamente.", confirmLabel: "Elimina scheda", destructive: true }))) return;
    if (isNew) {
      clearDraft("workout", plan.id);
      router.push("/workouts");
      return;
    }
    setBusy("delete");
    const res = await deleteWorkoutPlanAction(plan.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    clearDraft("workout", plan.id);
    toast.success("Scheda eliminata");
    router.push("/workouts");
  };

  const setClient = (id: string | null, list = clients) => {
    const prev = clients.find((c) => c.id === plan.clientId);
    const next = list.find((c) => c.id === id);
    const patch: { clientId: string | null; name?: string } = { clientId: id };
    if (!plan.name.trim() || plan.name === DEFAULT_NAME || plan.name === autoName(prev)) patch.name = autoName(next);
    dispatch({ type: "meta", patch });
  };

  const exerciseParts = (id: string) => {
    const pos = items.findIndex((e) => e.id === id);
    const name = byId.get(items[pos]?.exerciseId ?? "")?.name ?? "Esercizio";
    return [{ query: `day=${dayIndex}&exercise=${id}`, label: `${pos + 1}. ${name}` }];
  };

  const exportBody = () => {
    const used = new Set(plan.days.flatMap((d) => d.exercises.map((x) => x.exerciseId)));
    return {
      plan: toWorkoutInput(plan),
      clientName,
      exercises: exercises.filter((e) => used.has(e.id)).map((e) => ({ id: e.id, name: e.name, primaryMuscles: e.primaryMuscles, imageUrls: e.imageUrls.slice(0, 2) })),
    };
  };

  const published = plan.status === "published";
  const hasExercises = days.some((d) => d.exercises.length > 0);
  const shareExerciseName = share.exerciseId ? (byId.get(items.find((e) => e.id === share.exerciseId)?.exerciseId ?? "")?.name ?? "") : "";

  const detailsProps = (ex: NonNullable<typeof exercise>) => ({
    item: ex,
    exercise: byId.get(ex.exerciseId),
    index: items.findIndex((e) => e.id === ex.id),
    total: items.length,
    superset: supersets.get(ex.id),
    onChange: (patch: ExercisePatch) => dispatch({ type: "update-exercise", id: ex.id, patch }),
    onDuplicate: () => dispatch({ type: "duplicate-exercise", id: ex.id, newId: uuid() }),
    onMove: (dir: -1 | 1) => moveExercise(ex.id, dir),
    onReplace: () => setPicker({ open: true, replace: ex.id }),
    onLinkNext: () => dispatch({ type: "link-next", id: ex.id }),
    onUnlink: () => dispatch({ type: "unlink", id: ex.id }),
    onShareImage: () => setShare({ open: true, exerciseId: ex.id }),
  });

  /* ------------------------------- rendering ------------------------------- */
  const moreMenu = (
    <DropdownMenuContent className="w-64">
      <DropdownMenuItem onSelect={() => void saveNow()}>
        <Save /> Salva ora
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => dispatch({ type: "status", status: published ? "draft" : "published" })} disabled={!published && (!plan.clientId || !hasExercises)}>
        {published ? <CircleDashed /> : <CheckCircle2 />} {published ? "Riporta in bozza" : "Segna come attiva"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => setDuplicateFor(true)} disabled={!hasExercises}>
        <Copy /> Duplica per un altro cliente
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void startFromThis()} disabled={!hasExercises}>
        <FilePlus2 /> Usa come modello per una nuova scheda
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem destructive onSelect={() => void deletePlan()} disabled={busy === "delete"}>
        <Trash2 /> Elimina scheda
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      <Topbar
        title={isNew ? "Nuova scheda di allenamento" : plan.name || "Scheda di allenamento"}
        breadcrumbs={[{ label: "Schede", href: "/workouts" }, { label: isNew ? "Nuova scheda" : plan.name }]}
        backHref="/workouts"
        backLabel="Torna alle schede"
        compactSearch
        actions={
          <>
            <SaveIndicator status={autosave.status} error={autosave.error} onRetry={() => void saveNow()} className="max-w-[240px] max-xl:hidden" />
            <Button variant="ghost" size="icon" onClick={undo} disabled={!canUndo} aria-label="Annulla l'ultima modifica" title="Annulla (Ctrl/⌘+Z)">
              <Undo2 />
            </Button>
            <Button variant="ghost" size="icon" onClick={redo} disabled={!canRedo} aria-label="Ripristina la modifica annullata" title="Ripristina (Ctrl/⌘+Shift+Z)" className="max-lg:hidden">
              <Redo2 />
            </Button>
            <Button variant="outline" onClick={() => setPreview(true)}>
              <Eye /> <span className="max-xl:sr-only">Anteprima</span>
            </Button>
            <Button variant="whatsapp" onClick={() => setShare({ open: true, exerciseId: null })} disabled={!hasExercises}>
              <MessageCircle /> <span className="max-lg:sr-only">Condividi su WhatsApp</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Altre azioni">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              {moreMenu}
            </DropdownMenu>
          </>
        }
        mobileActions={
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon" onClick={undo} disabled={!canUndo} aria-label="Annulla l'ultima modifica">
              <Undo2 />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Altre azioni">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              {moreMenu}
            </DropdownMenu>
          </div>
        }
      />

      <main id="main" className="mx-auto w-full max-w-[1480px] flex-1 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+104px)] sm:px-4 md:px-6 lg:pb-10 xl:px-8">
        <div className="mb-3 flex min-h-6 items-center justify-between gap-3 xl:hidden">
          <SaveIndicator status={autosave.status} error={autosave.error} onRetry={() => void saveNow()} />
          <StatusPill published={published} />
        </div>

        {/* Steps 1–2: client and name */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="min-w-0">
            <StepLabel n={1} done={Boolean(plan.clientId)}>
              Cliente
            </StepLabel>
            <ClientPicker clients={clients} value={plan.clientId} onChange={(id) => setClient(id)} onCreateRequest={(name) => setQuickClient({ open: true, name })} />
          </div>
          <div className="min-w-0">
            <StepLabel n={2} done={Boolean(plan.name.trim())}>
              Nome della scheda
            </StepLabel>
            <label className="flex h-[70px] flex-col justify-center rounded-2xl border bg-card px-4 shadow-card focus-within:border-primary/40 focus-within:ring-[3px] focus-within:ring-ring/15">
              <span className="sr-only">Nome della scheda</span>
              <input
                value={plan.name}
                maxLength={100}
                onChange={(e) => dispatch({ type: "meta", patch: { name: e.target.value } })}
                placeholder="Es. Forza e tonificazione"
                className="w-full bg-transparent text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/70"
              />
            </label>
          </div>
        </div>

        {isNew && !hasExercises && templates.length > 0 && (
          <TemplateStrip
            templates={templates.map((t) => ({ id: t.id, name: t.name, meta: `${t.clientName ?? "Senza cliente"} · ${t.days === 1 ? "1 giorno" : `${t.days} giorni`} · ${t.exercises} esercizi` }))}
            onPick={(id) => router.push(`/workouts/new?from=${id}${plan.clientId ? `&client=${plan.clientId}` : ""}`)}
          />
        )}

        {/* Steps 3–5: days · exercises · details */}
        <div className="mt-5 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(320px,370px)] xl:grid-cols-[250px_minmax(0,1fr)_400px]">
          <section aria-labelledby="days-h" className="min-w-0 lg:sticky lg:top-[80px] lg:self-start">
            <StepLabel n={3} done={days.length > 0} id="days-h">
              Giorni
            </StepLabel>
            <DaysList
              days={days}
              activeId={day?.id ?? null}
              onSelect={(id) => dispatch({ type: "select-day", id })}
              onAdd={addDay}
              onRename={(d) => {
                dispatch({ type: "select-day", id: d.id });
                window.setTimeout(() => dayNameRef.current?.focus(), 60);
              }}
              onDuplicate={duplicateDay}
              onMove={(d, dir) => dispatch({ type: "move-day", id: d.id, dir })}
              onRemove={removeDay}
            />
          </section>

          <section aria-labelledby="ex-h" className="min-w-0">
            <StepLabel n={4} done={hasExercises} id="ex-h">
              Esercizi
            </StepLabel>
            {day ? (
              <div className="rounded-3xl border bg-card p-3 shadow-card md:p-4">
                <div className="flex items-start gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="block px-0.5 text-[12px] font-medium text-muted-foreground">Nome del giorno</span>
                    <input
                      ref={dayNameRef}
                      value={day.title ?? ""}
                      maxLength={80}
                      placeholder={`Giorno ${dayIndex + 1} (es. Gambe e glutei)`}
                      onChange={(e) => dispatch({ type: "update-day", id: day.id, patch: { title: e.target.value || null } })}
                      className="h-10 w-full rounded-lg bg-transparent px-0.5 text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/60 focus-visible:bg-muted focus-visible:px-2"
                    />
                  </label>
                  <Button size="round" className="mt-1 max-lg:hidden" onClick={() => setPicker({ open: true, replace: null })} aria-label={`Aggiungi esercizi a ${currentDayLabel}`} title="Aggiungi esercizi">
                    <Plus strokeWidth={2.5} />
                  </Button>
                </div>
                <DayNotes key={day.id} value={day.notes} onChange={(notes) => dispatch({ type: "update-day", id: day.id, patch: { notes } })} />

                {items.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setPicker({ open: true, replace: null })}
                    className="mt-3 flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-pale/50 px-4 py-8 text-center outline-none hover:bg-pale focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  >
                    <span className="grid size-12 place-items-center rounded-full bg-primary text-white shadow-[0_2px_6px_rgb(11_125_180/0.35)]">
                      <Plus className="size-6" strokeWidth={2.4} />
                    </span>
                    <span className="text-[15px] font-semibold text-forest">Aggiungi il primo esercizio</span>
                    <span className="text-[13px] text-muted-foreground">Cerca nella libreria o crea un esercizio personalizzato</span>
                  </button>
                ) : (
                  <ExerciseList
                    items={items}
                    byId={byId}
                    supersets={supersets}
                    selectedId={isDesktop ? state.exerciseId : null}
                    onOpen={openExercise}
                    onMove={(from, to) => dispatch({ type: "move-exercise", from, to })}
                    onMoveStep={moveExercise}
                    onRemove={removeExercise}
                  />
                )}
                {items.length > 0 && (
                  <Button variant="outline" className="mt-3 h-11 w-full rounded-2xl text-forest max-lg:hidden" onClick={() => setPicker({ open: true, replace: null })}>
                    <Plus /> Aggiungi esercizio
                  </Button>
                )}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed bg-card p-8 text-center">
                <p className="text-[14px] text-muted-foreground">Nessun giorno nella scheda.</p>
                <Button className="mt-3" onClick={addDay}>
                  <Plus /> Aggiungi giorno
                </Button>
              </div>
            )}

            <div className="mt-4 rounded-3xl border bg-card p-4 shadow-card">
              <label htmlFor="plan-notes" className="text-[13px] font-semibold">
                Note generali della scheda <span className="font-normal text-muted-foreground">(facoltative)</span>
              </label>
              <Textarea
                id="plan-notes"
                rows={2}
                maxLength={1000}
                value={plan.notes ?? ""}
                onChange={(e) => dispatch({ type: "meta", patch: { notes: e.target.value || null } })}
                placeholder="Riscaldamento, progressione dei carichi, recupero…"
                className="mt-2 text-[16px] md:text-[14px]"
              />
            </div>
          </section>

          <section aria-labelledby="det-h" className="min-w-0 max-lg:hidden lg:sticky lg:top-[80px] lg:self-start">
            <StepLabel n={5} done={Boolean(exercise)} id="det-h">
              Dettagli esercizio
            </StepLabel>
            <div className="scrollbar-thin max-h-[calc(100dvh-210px)] overflow-y-auto rounded-3xl border bg-card p-4 shadow-card">
              {isDesktop && exercise && day ? (
                <ExerciseDetails key={exercise.id} {...detailsProps(exercise)} onRemove={() => removeExercise(exercise.id)} />
              ) : (
                <div className="px-2 py-10 text-center text-[13.5px] text-muted-foreground">
                  {items.length ? "Seleziona un esercizio per modificare serie, ripetizioni, carico, recupero e istruzioni." : "Gli esercizi che aggiungi compariranno qui con tutti i dettagli."}
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11 rounded-2xl" onClick={() => setPreview(true)}>
                <Eye /> 6 · Anteprima
              </Button>
              <Button variant="whatsapp" className="h-11 rounded-2xl" onClick={() => setShare({ open: true, exerciseId: null })} disabled={!hasExercises}>
                <MessageCircle /> 7 · Condividi
              </Button>
            </div>
          </section>
        </div>
      </main>

      {/* Phones and tablets: bottom action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)] backdrop-blur-xl lg:hidden" data-editor-bar>
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <Button className="h-12 min-w-0 flex-1 rounded-2xl text-[15px]" onClick={() => setPicker({ open: true, replace: null })}>
            <Plus className="size-5" strokeWidth={2.4} /> <span className="truncate">Aggiungi esercizio</span>
          </Button>
          <Button variant="outline" size="icon" className="size-12 rounded-2xl" onClick={() => setPreview(true)} aria-label="Anteprima">
            <Eye className="size-5" />
          </Button>
          <Button variant="whatsapp" size="icon" className="size-12 rounded-2xl" onClick={() => setShare({ open: true, exerciseId: null })} disabled={!hasExercises} aria-label="Condividi su WhatsApp">
            <MessageCircle className="size-5" />
          </Button>
        </div>
      </div>

      {/* Phones and tablets: exercise details in a sheet */}
      <Sheet open={!isDesktop && detailsOpen && Boolean(exercise)} onOpenChange={setDetailsOpen}>
        <SheetContent side="bottom" className="md:inset-x-auto md:top-2 md:right-2 md:bottom-2 md:max-h-none md:w-[440px] md:rounded-3xl" onOpenAutoFocus={(e) => e.preventDefault()}>
          <SheetTitle className="sr-only">Dettagli esercizio</SheetTitle>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-3">
            {exercise && (
              <ExerciseDetails
                key={exercise.id}
                {...detailsProps(exercise)}
                onRemove={() => {
                  removeExercise(exercise.id);
                  setDetailsOpen(false);
                }}
              />
            )}
          </div>
          <div className="border-t px-4 pt-3 pb-3">
            <Button className="h-11 w-full rounded-2xl" onClick={() => setDetailsOpen(false)}>
              Fatto
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ExercisePicker
        open={picker.open}
        onOpenChange={(open) => setPicker((p) => ({ open, replace: open ? p.replace : null }))}
        exercises={exercises}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        onPick={addExercise}
        onCreated={onCustomCreated}
        usedIds={usedIds}
        dayLabel={currentDayLabel}
        replaceMode={Boolean(picker.replace)}
      />

      <WorkoutPreview
        open={preview}
        onOpenChange={setPreview}
        plan={plan}
        byId={byId}
        clientName={clientName}
        onShare={() => {
          setPreview(false);
          setShare({ open: true, exerciseId: null });
        }}
      />

      <ShareDialog
        open={share.open}
        onOpenChange={(open) => setShare((s) => ({ open, exerciseId: open ? s.exerciseId : null }))}
        kind="workout"
        planId={plan.id}
        prepare={ensureSaved}
        body={exportBody}
        client={client}
        defaultMessage={shareMessage ?? DEFAULT_SHARE_MESSAGE.workout}
        fileBase={share.exerciseId ? `Esercizio - ${shareExerciseName}` : ["Scheda allenamento", clientName, plan.name.trim()].filter(Boolean).join(" - ")}
        parts={share.exerciseId ? exerciseParts(share.exerciseId) : workoutImageParts(plan)}
        pdfStyles
        imagesOnly={Boolean(share.exerciseId)}
        title={share.exerciseId ? "Condividi l'esercizio" : undefined}
      />

      <QuickClientDialog
        open={quickClient.open}
        initialName={quickClient.name}
        onOpenChange={(open) => setQuickClient((q) => ({ ...q, open }))}
        onCreated={(c) => {
          const option: ClientOption = { id: c.id, firstName: c.firstName, lastName: c.lastName, phone: c.phone, avatarUrl: c.avatarUrl, goal: c.goal, status: c.status, workout: null, nutrition: null };
          setExtraClients((list) => [...list, option]);
          if (!duplicateFor) setClient(c.id, [...clients, option]);
        }}
      />

      <DuplicateDialog open={duplicateFor} onOpenChange={setDuplicateFor} clients={clients} busy={busy === "duplicate"} onConfirm={duplicateForClient} />
      {leaveDialog}
    </>
  );
}

/* ------------------------------------------------------------------------- */

function DayNotes({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [open, setOpen] = React.useState(Boolean(value));
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-0.5 rounded-md px-0.5 text-[13px] font-medium text-forest hover:underline">
        + Note del giorno
      </button>
    );
  return (
    <Textarea
      aria-label="Note del giorno"
      rows={2}
      maxLength={1000}
      value={value ?? ""}
      autoFocus={!value}
      placeholder="Es. riscaldamento 10 minuti, focus sulla tecnica"
      onChange={(e) => onChange(e.target.value || null)}
      className="mt-2 text-[16px] md:text-[14px]"
    />
  );
}

/* --------------------------------- Days --------------------------------- */

function DaysList({
  days,
  activeId,
  onSelect,
  onAdd,
  onRename,
  onDuplicate,
  onMove,
  onRemove,
}: {
  days: WorkoutDay[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (d: WorkoutDay) => void;
  onDuplicate: (d: WorkoutDay) => void;
  onMove: (d: WorkoutDay, dir: -1 | 1) => void;
  onRemove: (d: WorkoutDay) => void;
}) {
  const full = days.length >= MAX_DAYS;
  const menu = (d: WorkoutDay, i: number) => (
    <DropdownMenuContent align="start" className="w-56">
      <DropdownMenuItem onSelect={() => onRename(d)}>
        <Pencil /> Rinomina
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onDuplicate(d)} disabled={full}>
        <Copy /> Duplica
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onMove(d, -1)} disabled={i === 0}>
        <ArrowUp /> Sposta prima
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onMove(d, 1)} disabled={i === days.length - 1}>
        <ArrowDown /> Sposta dopo
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem destructive onSelect={() => onRemove(d)}>
        <Trash2 /> Elimina giorno
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      {/* Desktop: vertical list */}
      <ul className="flex flex-col gap-1.5 max-lg:hidden">
        {days.map((d, i) => {
          const active = d.id === activeId;
          return (
            <li key={d.id} className={cn("flex items-center rounded-2xl border transition-colors", active ? "border-primary/40 bg-pale" : "bg-card hover:bg-muted")}>
              <button type="button" onClick={() => onSelect(d.id)} aria-current={active || undefined} className="flex min-w-0 flex-1 flex-col rounded-2xl px-3.5 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
                <span className={cn("truncate text-[14px] font-semibold", active && "text-forest")}>{dayLabel(d, i)}</span>
                <span className="text-[12px] text-muted-foreground">{d.exercises.length === 1 ? "1 esercizio" : `${d.exercises.length} esercizi`}</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="mr-1.5 shrink-0" aria-label={`Opzioni ${dayLabel(d, i)}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                {menu(d, i)}
              </DropdownMenu>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onAdd}
            disabled={full}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-dashed px-3.5 py-2.5 text-[14px] font-semibold text-forest outline-none hover:bg-pale focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="grid size-7 place-items-center rounded-full bg-primary text-white">
              <Plus className="size-4" strokeWidth={2.5} />
            </span>
            {full ? "Massimo 7 giorni" : "Aggiungi giorno"}
          </button>
        </li>
      </ul>

      {/* Phones and tablets: horizontal chips */}
      <div className="flex items-center gap-2 lg:hidden">
        <div className="scrollbar-none -mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5" role="tablist" aria-label="Giorni della scheda">
          {days.map((d, i) => {
            const active = d.id === activeId;
            return (
              <div key={d.id} className={cn("flex shrink-0 items-center rounded-full border", active ? "border-primary bg-pale" : "bg-card")}>
                <button type="button" role="tab" aria-selected={active} onClick={() => onSelect(d.id)} className={cn("flex h-10 max-w-[190px] items-center gap-1.5 pl-3.5 text-[13.5px] font-semibold outline-none", active ? "pr-0.5" : "pr-3")}>
                  <span className={cn("truncate", active && "text-forest")}>{dayLabel(d, i)}</span>
                  <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular">{d.exercises.length}</span>
                </button>
                {active && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="grid size-9 place-items-center rounded-full text-forest" aria-label={`Opzioni ${dayLabel(d, i)}`}>
                        <MoreHorizontal className="size-4" />
                      </button>
                    </DropdownMenuTrigger>
                    {menu(d, i)}
                  </DropdownMenu>
                )}
              </div>
            );
          })}
        </div>
        <Button size="round-sm" className="shrink-0" onClick={onAdd} disabled={full} aria-label={full ? "Massimo 7 giorni" : "Aggiungi giorno"} title="Aggiungi giorno">
          <Plus strokeWidth={2.5} />
        </Button>
      </div>
    </>
  );
}

/* ------------------------------- Exercises ------------------------------- */

function ExerciseList({
  items,
  byId,
  supersets,
  selectedId,
  onOpen,
  onMove,
  onMoveStep,
  onRemove,
}: {
  items: WorkoutDay["exercises"];
  byId: Map<string, Exercise>;
  supersets: Map<string, SupersetInfo>;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onMoveStep: (id: string, dir: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const nameOf = (id: UniqueIdentifier) => byId.get(items.find((e) => e.id === id)?.exerciseId ?? "")?.name ?? "Esercizio";
  const posOf = (id: UniqueIdentifier) => items.findIndex((e) => e.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Hai preso ${nameOf(active.id)}, posizione ${posOf(active.id)} di ${items.length}.`,
    onDragOver: ({ active, over }) => (over ? `${nameOf(active.id)} sopra la posizione ${posOf(over.id)}.` : `${nameOf(active.id)} fuori dall'elenco.`),
    onDragEnd: ({ active, over }) => (over ? `${nameOf(active.id)} spostato in posizione ${posOf(over.id)}.` : `${nameOf(active.id)} rilasciato.`),
    onDragCancel: ({ active }) => `Spostamento annullato: ${nameOf(active.id)} è tornato al suo posto.`,
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onMove(posOf(active.id) - 1, posOf(over.id) - 1);
  };

  return (
    <DndContext
      id="workout-exercises"
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={onDragEnd}
      accessibility={{ announcements, screenReaderInstructions: { draggable: "Per spostare un esercizio premi spazio o invio, usa le frecce su e giù e premi di nuovo spazio o invio. Esc annulla." } }}
    >
      <SortableContext items={items.map((e) => e.id)} strategy={verticalListSortingStrategy}>
        <ol className="mt-3 flex flex-col gap-2" aria-label="Esercizi del giorno">
          {items.map((item, index) => (
            <ExerciseRow
              key={item.id}
              item={item}
              index={index}
              total={items.length}
              exercise={byId.get(item.exerciseId)}
              superset={supersets.get(item.id)}
              selected={selectedId === item.id}
              onOpen={() => onOpen(item.id)}
              onMoveStep={(dir) => onMoveStep(item.id, dir)}
              onRemove={() => onRemove(item.id)}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function ExerciseRow({
  item,
  index,
  total,
  exercise,
  superset,
  selected,
  onOpen,
  onMoveStep,
  onRemove,
}: {
  item: WorkoutDay["exercises"][number];
  index: number;
  total: number;
  exercise: Exercise | undefined;
  superset: SupersetInfo | undefined;
  selected: boolean;
  onOpen: () => void;
  onMoveStep: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const name = exercise?.name ?? "Esercizio";
  return (
    <li
      ref={setNodeRef}
      data-exercise-id={item.id}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative flex items-center gap-1 rounded-2xl border bg-card pr-1 transition-[box-shadow,background-color]",
        selected ? "border-primary/50 bg-pale/70 ring-2 ring-primary/20" : "hover:bg-muted/60",
        superset && "border-l-4 border-l-brand",
        isDragging && "z-10 shadow-raised",
      )}
    >
      <button
        type="button"
        className="grid h-14 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-l-2xl text-muted-foreground/70 active:cursor-grabbing"
        aria-label={`Trascina per spostare ${name}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
        <Thumb src={exercise?.imageUrls[0]} className="size-12 rounded-xl" sizes="48px" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="flex items-baseline gap-1.5">
            <span className="text-[12px] font-semibold text-muted-foreground tabular">{superset ? `${superset.label}${superset.index}` : `${index + 1}.`}</span>
            <span className="truncate text-[14.5px] font-semibold">{name}</span>
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular">
            {superset?.isFirst ? `${supersetKind(superset.size)} · ` : ""}
            {prescription(item)}
          </span>
          {item.notes && <span className="mt-0.5 block truncate text-[12px] text-muted-foreground/90 italic">{item.notes}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 lg:hidden" aria-hidden />
      </button>
      <div className="flex shrink-0 flex-col max-sm:hidden">
        <button type="button" onClick={() => onMoveStep(-1)} disabled={index === 0} className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={`Sposta su ${name}`}>
          <ArrowUp className="size-4" />
        </button>
        <button type="button" onClick={() => onMoveStep(1)} disabled={index === total - 1} className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={`Sposta giù ${name}`}>
          <ArrowDown className="size-4" />
        </button>
      </div>
      <button type="button" onClick={onRemove} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-danger-soft hover:text-destructive max-sm:hidden" aria-label={`Elimina ${name}`}>
        <Trash2 className="size-4" />
      </button>
    </li>
  );
}
