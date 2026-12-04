"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Apple,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Coffee,
  Copy,
  Eraser,
  Eye,
  FilePlus2,
  Leaf,
  MessageCircle,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  Save,
  Soup,
  Target,
  Trash2,
  Undo2,
  Utensils,
  UtensilsCrossed,
} from "lucide-react";
import type { ClientOption, Food, MealDef, MealEntry, NutritionDay, NutritionPlan, NutritionTargets } from "@/lib/domain/types";
import { MAX_DAYS, MEAL_SLOT_LABELS, isBuiltinSlot, type MealSlot } from "@/lib/domain/constants";
import { cellEntries, entryQuality, formatAmount, hasTargets, mealLabel, summarizeQuality, totalLabel, totalsText } from "@/lib/domain/nutrition";
import { deleteNutritionPlanAction, duplicateNutritionPlanAction, saveNutritionPlanAction } from "@/lib/actions/nutrition";
import { nutritionImageParts } from "@/lib/export/parts";
import { DEFAULT_SHARE_MESSAGE } from "@/lib/whatsapp";
import { cn, parseDecimal } from "@/lib/utils";
import { Topbar } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menus";
import { Popover, PopoverContent, PopoverTrigger, Sheet, SheetContent, SheetTitle } from "@/components/ui/overlays";
import { ClientPicker } from "@/components/common/client-picker";
import { Thumb } from "@/components/common/basics";
import { useConfirm } from "@/components/common/confirm";
import { QuickClientDialog } from "@/components/clients/quick-client-dialog";
import { SaveIndicator, clearDraft, readDraft, useAutosave } from "@/components/editor/autosave";
import { useUndoShortcuts } from "@/components/editor/use-history";
import { DuplicateDialog, StatusPill, StepLabel, TemplateStrip, useSaveBeforeLeave } from "@/components/editor/editor-ui";
import { ShareDialog } from "@/components/share/share-dialog";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { FoodPicker } from "./food-picker";
import { ItemDetails, QualityTag } from "./item-details";
import { CopyMealDialog, MealDialog, type MealDraft } from "./meal-dialog";
import { NutritionPreview } from "./nutrition-preview";
import { contentSnapshot, newMealSlot, toNutritionInput, useNutritionEditor, type DaysPreset, type ItemPatch } from "./use-nutrition-editor";

export interface NutritionTemplateOption {
  id: string;
  name: string;
  clientName: string | null;
  days: number;
  items: number;
}

interface Props {
  initialPlan: NutritionPlan;
  isNew: boolean;
  foods: Food[];
  clients: ClientOption[];
  shareMessage: string | null;
  templates: NutritionTemplateOption[];
}

const DEFAULT_NAME = "Nuova scheda alimentare";
const autoName = (c: ClientOption | null | undefined) => (c ? `Alimentazione ${c.firstName}` : DEFAULT_NAME);

const SLOT_ICONS: Record<string, typeof Coffee> = {
  breakfast: Coffee,
  morning_snack: Apple,
  lunch: UtensilsCrossed,
  afternoon_snack: Leaf,
  dinner: Soup,
  pre_bed: Moon,
};
function SlotIcon({ slot, className }: { slot: MealSlot; className?: string }) {
  const Icon = SLOT_ICONS[slot] ?? Utensils;
  return <Icon className={className} />;
}

type PickerState = { open: boolean; slot: MealSlot | null; alternativeOf: string | null; view: "list" | "custom" | "recipe" };

export function NutritionEditor({ initialPlan, isNew: initiallyNew, foods: initialFoods, clients: clientProps, shareMessage, templates }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const { state, dispatch, canUndo, canRedo, undo, redo } = useNutritionEditor(initialPlan);
  const { plan } = state;
  const { days, meals: mealDefs } = plan.settings;
  const day = days.find((d) => d.index === state.day) ?? days[0] ?? null;

  const [isNew, setIsNew] = React.useState(initiallyNew);
  const [extraFoods, setExtraFoods] = React.useState<Food[]>([]);
  const [extraClients, setExtraClients] = React.useState<ClientOption[]>([]);
  const [picker, setPicker] = React.useState<PickerState>({ open: false, slot: null, alternativeOf: null, view: "list" });
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [mealDialog, setMealDialog] = React.useState<{ open: boolean; slot: MealSlot | null }>({ open: false, slot: null });
  const [copyMeal, setCopyMeal] = React.useState<MealSlot | null>(null);
  const [preview, setPreview] = React.useState(false);
  const [share, setShare] = React.useState(false);
  const [quickClient, setQuickClient] = React.useState<{ open: boolean; name: string }>({ open: false, name: "" });
  const [duplicateFor, setDuplicateFor] = React.useState(false);
  const [busy, setBusy] = React.useState<null | "duplicate" | "delete" | "save">(null);
  const dayNameRef = React.useRef<HTMLInputElement>(null);

  const foods = React.useMemo(() => {
    const map = new Map(initialFoods.map((f) => [f.id, f]));
    for (const f of extraFoods) map.set(f.id, f);
    return [...map.values()];
  }, [initialFoods, extraFoods]);
  const foodById = React.useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const sourceOf = React.useCallback((id: string) => foodById.get(id)?.source, [foodById]);
  const clients = React.useMemo(() => [...clientProps, ...extraClients.filter((c) => !clientProps.some((p) => p.id === c.id))], [clientProps, extraClients]);
  const client = clients.find((c) => c.id === plan.clientId) ?? null;
  const clientName = client ? `${client.firstName} ${client.lastName}` : null;
  const dayItems = React.useMemo(() => (day ? plan.meals.filter((m) => m.day === day.index) : []), [plan.meals, day]);
  const selected = dayItems.find((m) => m.id === selectedId) ?? null;
  const hasItems = plan.meals.length > 0;
  const published = plan.status === "published";

  /* ------------------------------ saving ------------------------------ */
  const autosave = useAutosave({
    kind: "nutrition",
    id: plan.id,
    value: plan,
    snapshot: contentSnapshot,
    initialSaved: initiallyNew ? null : contentSnapshot(initialPlan),
    enabled: !isNew || canUndo,
    save: async (p) => {
      const res = await saveNutritionPlanAction(toNutritionInput(p));
      return res.ok ? { ok: true, value: res.data } : { ok: false, error: res.error };
    },
    onSaved: (saved) => {
      dispatch({ type: "server-saved", plan: saved });
      if (isNew) {
        setIsNew(false);
        window.history.replaceState(null, "", `/nutrition/${saved.id}`);
      }
    },
  });

  React.useEffect(() => {
    const draft = readDraft<NutritionPlan>("nutrition", initialPlan.id);
    if (!draft || contentSnapshot(draft.value) === contentSnapshot(initialPlan)) {
      if (draft) clearDraft("nutrition", initialPlan.id);
      return;
    }
    const stale = !initiallyNew && draft.base !== null && draft.base !== initialPlan.updatedAt;
    if (stale) {
      toast("C'è una bozza non salvata di questa scheda", {
        description: "La scheda è stata modificata dopo. Vuoi recuperare comunque la bozza?",
        duration: 20_000,
        action: { label: "Recupera", onClick: () => (dispatch({ type: "replace-plan", plan: draft.value }), autosave.markRecovered()) },
        cancel: { label: "Ignora", onClick: () => clearDraft("nutrition", initialPlan.id) },
      });
      return;
    }
    dispatch({ type: "replace-plan", plan: draft.value });
    autosave.markRecovered();
    toast.success("Bozza recuperata.", { description: "Le modifiche non salvate sono state ripristinate.", action: { label: "Annulla", onClick: () => undo() } });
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

  /* ------------------------------ items ------------------------------ */
  const openPicker = (slot: MealSlot, view: PickerState["view"] = "list", alternativeOf: string | null = null) => setPicker({ open: true, slot, alternativeOf, view });

  const addItems = (entries: MealEntry[]) => {
    if (!day || !picker.slot) return;
    const slot = picker.slot;
    const alt = picker.alternativeOf;
    const list = entries.map((e) => ({ ...e, day: day.index, slot, alternative: Boolean(alt) }));
    dispatch({ type: "add-items", day: day.index, slot, entries: list, afterId: alt ?? undefined });
    if (alt && list[0]) setSelectedId(list[0].id);
  };

  const updateItem = (id: string, patch: ItemPatch) => dispatch({ type: "update-item", id, patch });

  const removeItem = (item: MealEntry) => {
    dispatch({ type: "remove-item", id: item.id });
    if (selectedId === item.id) {
      setSelectedId(null);
      setDetailsOpen(false);
    }
    toast(`${item.name || "Alimento"} eliminato`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  const openItem = (id: string) => {
    setSelectedId(id);
    if (!isDesktop) setDetailsOpen(true);
  };

  /* ------------------------------ meals ------------------------------ */
  const mealPatch = (slot: MealSlot, draft: MealDraft) => ({
    name: isBuiltinSlot(slot) && draft.name.toLowerCase() === MEAL_SLOT_LABELS[slot].toLowerCase() ? null : draft.name,
    time: draft.time,
    notes: draft.notes,
    preparation: draft.preparation,
    imageUrl: draft.imageUrl,
  });

  const submitMeal = (draft: MealDraft) => {
    if (mealDialog.slot) {
      dispatch({ type: "update-meal", slot: mealDialog.slot, patch: mealPatch(mealDialog.slot, draft) });
    } else {
      if (mealDefs.length >= 12) return void toast.error("Puoi creare al massimo 12 pasti.");
      const slot = draft.slot ?? newMealSlot();
      dispatch({ type: "add-meal", def: { slot, ...mealPatch(slot, draft) } });
      toast.success(`Pasto “${draft.name}” creato`);
    }
    setMealDialog({ open: false, slot: null });
  };

  const removeMeal = async (def: MealDef) => {
    const count = plan.meals.filter((m) => m.slot === def.slot).length;
    const name = mealLabel(def);
    if (
      count > 0 &&
      !(await confirm({
        title: `Eliminare il pasto “${name}”?`,
        description: `${count === 1 ? "1 alimento verrà eliminato" : `${count} alimenti verranno eliminati`}${days.length > 1 ? " in tutti i giorni" : ""}. Potrai comunque annullare.`,
        confirmLabel: "Elimina pasto",
        destructive: true,
      }))
    )
      return;
    dispatch({ type: "remove-meal", slot: def.slot });
    toast(`Pasto “${name}” eliminato`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  const clearMeal = (def: MealDef) => {
    if (!day) return;
    dispatch({ type: "clear-cell", day: day.index, slot: def.slot });
    toast(`“${mealLabel(def)}” svuotato in ${day.name}`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  /* ------------------------------ days ------------------------------ */
  const addDay = () => {
    if (days.length >= MAX_DAYS) return void toast.error("Puoi creare al massimo 7 giorni.");
    dispatch({ type: "add-day" });
    setSelectedId(null);
    window.setTimeout(() => dayNameRef.current?.select(), 60);
  };

  const removeDay = async (d: NutritionDay) => {
    const count = plan.meals.filter((m) => m.day === d.index).length;
    if (
      count > 0 &&
      !(await confirm({
        title: `Eliminare “${d.name}”?`,
        description: `${count === 1 ? "1 alimento verrà eliminato" : `${count} alimenti verranno eliminati`} insieme al giorno. Potrai comunque annullare.`,
        confirmLabel: "Elimina giorno",
        destructive: true,
      }))
    )
      return;
    dispatch({ type: "remove-day", index: d.index });
    setSelectedId(null);
    toast(`${d.name} eliminato`, { action: { label: "Annulla", onClick: () => undo() } });
  };

  const duplicateDay = (d: NutritionDay) => {
    if (days.length >= MAX_DAYS) return void toast.error("Puoi creare al massimo 7 giorni.");
    dispatch({ type: "duplicate-day", index: d.index });
    setSelectedId(null);
    toast.success("Giorno duplicato");
  };

  /* ------------------------------ plan ------------------------------ */
  const setClient = (id: string | null, list = clients) => {
    const prev = clients.find((c) => c.id === plan.clientId);
    const next = list.find((c) => c.id === id);
    const patch: { clientId: string | null; name?: string } = { clientId: id };
    if (!plan.name.trim() || plan.name === DEFAULT_NAME || plan.name === autoName(prev)) patch.name = autoName(next);
    dispatch({ type: "meta", patch });
  };

  const duplicateForClient = async (clientId: string | null) => {
    if (!(await ensureSaved())) return void toast.error("Salva la scheda prima di duplicarla.");
    setBusy("duplicate");
    const res = await duplicateNutritionPlanAction(plan.id, clientId);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setDuplicateFor(false);
    toast.success("Scheda duplicata: ora stai modificando la copia.");
    router.push(`/nutrition/${res.data.id}`);
  };

  const startFromThis = async () => {
    if (!(await ensureSaved())) return void toast.error("Salva la scheda prima di usarla come modello.");
    router.push(`/nutrition/new?from=${plan.id}`);
  };

  const deletePlan = async () => {
    if (!(await confirm({ title: `Eliminare “${plan.name || "questa scheda"}”?`, description: "La scheda verrà eliminata definitivamente.", confirmLabel: "Elimina scheda", destructive: true }))) return;
    if (isNew) {
      clearDraft("nutrition", plan.id);
      router.push("/nutrition");
      return;
    }
    setBusy("delete");
    const res = await deleteNutritionPlanAction(plan.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    clearDraft("nutrition", plan.id);
    toast.success("Scheda eliminata");
    router.push("/nutrition");
  };

  const exportBody = () => ({ plan: toNutritionInput(plan), clientName });

  const pickerTarget = picker.slot && day ? `${mealLabel(mealDefs.find((m) => m.slot === picker.slot) ?? { slot: picker.slot, name: null })} · ${day.name}` : "";
  const copyDef = copyMeal ? mealDefs.find((m) => m.slot === copyMeal) : undefined;

  const detailsFor = (item: MealEntry) => {
    const list = cellEntries(plan.meals, item.day, item.slot);
    const def = mealDefs.find((m) => m.slot === item.slot);
    return {
      item,
      food: item.foodId ? foodById.get(item.foodId) : undefined,
      context: `${def ? mealLabel(def) : "Pasto"} · ${day?.name ?? ""}`,
      index: list.findIndex((m) => m.id === item.id),
      total: list.length,
      onChange: (patch: ItemPatch) => updateItem(item.id, patch),
      onAddAlternative: () => openPicker(item.slot, "list", item.id),
      onDuplicate: () => dispatch({ type: "duplicate-item", id: item.id }),
      onMove: (dir: -1 | 1) => dispatch({ type: "move-item", id: item.id, dir }),
    };
  };

  /* ------------------------------ rendering ------------------------------ */
  const moreMenu = (
    <DropdownMenuContent className="w-64">
      <DropdownMenuItem onSelect={() => void saveNow()} disabled={busy === "save"}>
        <Save /> Salva ora
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => dispatch({ type: "status", status: published ? "draft" : "published" })} disabled={!published && (!plan.clientId || !hasItems)}>
        {published ? <CircleDashed /> : <CheckCircle2 />} {published ? "Riporta in bozza" : "Segna come attiva"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => setDuplicateFor(true)} disabled={!hasItems}>
        <Copy /> Duplica per un altro cliente
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void startFromThis()} disabled={!hasItems}>
        <FilePlus2 /> Usa come modello per una nuova scheda
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem destructive onSelect={() => void deletePlan()} disabled={busy === "delete"}>
        <Trash2 /> Elimina scheda
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  const addFoodMenu = (
    <DropdownMenuContent align="center" side="top" className="w-64">
      <DropdownMenuLabel>Aggiungi alimento a…</DropdownMenuLabel>
      {mealDefs.map((m) => (
        <DropdownMenuItem key={m.slot} onSelect={() => openPicker(m.slot)}>
          <SlotIcon slot={m.slot} /> {mealLabel(m)}
          {m.time && <span className="ml-auto text-[12px] text-muted-foreground tabular">{m.time}</span>}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => setMealDialog({ open: true, slot: null })}>
        <Plus /> Crea nuovo pasto
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      <Topbar
        title={isNew ? "Nuova scheda alimentare" : plan.name || "Scheda alimentare"}
        breadcrumbs={[{ label: "Alimentazione", href: "/nutrition" }, { label: isNew ? "Nuova scheda" : plan.name }]}
        backHref="/nutrition"
        backLabel="Torna alle schede alimentari"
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
            <Button variant="whatsapp" onClick={() => setShare(true)} disabled={!hasItems}>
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

        {/* Steps 1–2 */}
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
                placeholder="Es. Alimentazione settimana tipo"
                className="w-full bg-transparent text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/70"
              />
            </label>
          </div>
        </div>

        {isNew && !hasItems && templates.length > 0 && (
          <TemplateStrip
            templates={templates.map((t) => ({ id: t.id, name: t.name, meta: `${t.clientName ?? "Senza cliente"} · ${t.days === 1 ? "1 giorno" : `${t.days} giorni`} · ${t.items} alimenti` }))}
            onPick={(id) => router.push(`/nutrition/new?from=${id}${plan.clientId ? `&client=${plan.clientId}` : ""}`)}
          />
        )}

        <div className="mt-5 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(320px,370px)] xl:grid-cols-[250px_minmax(0,1fr)_400px]">
          {/* Step 3: days */}
          <section aria-labelledby="ndays-h" className="min-w-0 lg:sticky lg:top-[80px] lg:self-start">
            <StepLabel n={3} done={days.length > 0} id="ndays-h">
              Giorni
            </StepLabel>
            <DaysList
              days={days}
              counts={new Map(days.map((d) => [d.index, plan.meals.filter((m) => m.day === d.index && !m.alternative).length]))}
              activeIndex={day?.index ?? null}
              onSelect={(index) => {
                dispatch({ type: "select-day", index });
                setSelectedId(null);
              }}
              onAdd={addDay}
              onRename={(d) => {
                dispatch({ type: "select-day", index: d.index });
                window.setTimeout(() => dayNameRef.current?.select(), 60);
              }}
              onDuplicate={duplicateDay}
              onMove={(d, dir) => dispatch({ type: "move-day", index: d.index, dir })}
              onRemove={removeDay}
            />
            {!hasItems && <DayPresets current={days.length} onPick={(preset) => dispatch({ type: "preset", preset })} />}
          </section>

          {/* Step 4: meals and foods of the selected day */}
          <section aria-labelledby="nmeals-h" className="min-w-0">
            <StepLabel n={4} done={hasItems} id="nmeals-h">
              Pasti e alimenti
            </StepLabel>
            {day && (
              <div className="flex flex-col gap-3">
                <div className="rounded-3xl border bg-card p-3 shadow-card md:p-4">
                  <label className="block">
                    <span className="block px-0.5 text-[12px] font-medium text-muted-foreground">Nome del giorno</span>
                    <input
                      ref={dayNameRef}
                      value={day.name}
                      maxLength={40}
                      onChange={(e) => dispatch({ type: "rename-day", index: day.index, name: e.target.value })}
                      onBlur={(e) => !e.target.value.trim() && dispatch({ type: "rename-day", index: day.index, name: `Giorno ${days.findIndex((d) => d.index === day.index) + 1}` })}
                      placeholder="Es. Giorno di allenamento"
                      className="h-10 w-full rounded-lg bg-transparent px-0.5 text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/60 focus-visible:bg-muted focus-visible:px-2"
                    />
                  </label>
                  <DayTotals items={dayItems} sourceOf={sourceOf} targets={plan.targets} onTargets={(targets) => dispatch({ type: "targets", targets })} />
                </div>

                {mealDefs.map((def, i) => (
                  <MealCard
                    key={def.slot}
                    def={def}
                    items={cellEntries(plan.meals, day.index, def.slot)}
                    foodById={foodById}
                    selectedId={isDesktop ? selectedId : null}
                    first={i === 0}
                    last={i === mealDefs.length - 1}
                    multiDay={days.length > 1}
                    onTime={(time) => dispatch({ type: "update-meal", slot: def.slot, patch: { time } })}
                    onEdit={() => setMealDialog({ open: true, slot: def.slot })}
                    onAdd={(view) => openPicker(def.slot, view)}
                    onOpenItem={openItem}
                    onMoveItem={(id, dir) => dispatch({ type: "move-item", id, dir })}
                    onRemoveItem={removeItem}
                    onMove={(dir) => dispatch({ type: "move-meal", slot: def.slot, dir })}
                    onCopy={() => setCopyMeal(def.slot)}
                    onClear={() => clearMeal(def)}
                    onRemove={() => void removeMeal(def)}
                  />
                ))}

                <button
                  type="button"
                  onClick={() => setMealDialog({ open: true, slot: null })}
                  disabled={mealDefs.length >= 12}
                  className="flex w-full items-center justify-center gap-2.5 rounded-3xl border border-dashed border-primary/40 bg-pale/40 px-4 py-4 text-[15px] font-semibold text-forest outline-none hover:bg-pale focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-primary text-white">
                    <Plus className="size-[18px]" strokeWidth={2.5} />
                  </span>
                  Crea nuovo pasto
                </button>

                <div className="rounded-3xl border bg-card p-4 shadow-card">
                  <label htmlFor="nplan-notes" className="text-[13px] font-semibold">
                    Note generali della scheda <span className="font-normal text-muted-foreground">(facoltative)</span>
                  </label>
                  <Textarea
                    id="nplan-notes"
                    rows={2}
                    maxLength={1000}
                    value={plan.notes ?? ""}
                    onChange={(e) => dispatch({ type: "meta", patch: { notes: e.target.value || null } })}
                    placeholder="Idratazione, condimenti, sostituzioni consentite…"
                    className="mt-2 text-[16px] md:text-[14px]"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Step 5: details (desktop) */}
          <section aria-labelledby="ndet-h" className="min-w-0 max-lg:hidden lg:sticky lg:top-[80px] lg:self-start">
            <StepLabel n={5} done={Boolean(selected)} id="ndet-h">
              Dettagli alimento
            </StepLabel>
            <div className="scrollbar-thin max-h-[calc(100dvh-210px)] overflow-y-auto rounded-3xl border bg-card p-4 shadow-card">
              {isDesktop && selected ? (
                <ItemDetails key={selected.id} {...detailsFor(selected)} onRemove={() => removeItem(selected)} />
              ) : (
                <div className="px-2 py-10 text-center text-[13.5px] text-muted-foreground">
                  {dayItems.length ? "Seleziona un alimento per modificare quantità, valori, alternative e note." : "Gli alimenti che aggiungi compariranno qui con tutti i dettagli."}
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11 rounded-2xl" onClick={() => setPreview(true)}>
                <Eye /> 6 · Anteprima
              </Button>
              <Button variant="whatsapp" className="h-11 rounded-2xl" onClick={() => setShare(true)} disabled={!hasItems}>
                <MessageCircle /> 7 · Condividi
              </Button>
            </div>
          </section>
        </div>
      </main>

      {/* Phones and tablets: bottom action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)] backdrop-blur-xl lg:hidden" data-editor-bar>
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-12 min-w-0 flex-1 rounded-2xl text-[15px]">
                <Plus className="size-5" strokeWidth={2.4} /> <span className="truncate">Aggiungi alimento</span> <ChevronDown className="size-4 opacity-80" />
              </Button>
            </DropdownMenuTrigger>
            {addFoodMenu}
          </DropdownMenu>
          <Button variant="outline" size="icon" className="size-12 rounded-2xl" onClick={() => setPreview(true)} aria-label="Anteprima">
            <Eye className="size-5" />
          </Button>
          <Button variant="whatsapp" size="icon" className="size-12 rounded-2xl" onClick={() => setShare(true)} disabled={!hasItems} aria-label="Condividi su WhatsApp">
            <MessageCircle className="size-5" />
          </Button>
        </div>
      </div>

      <Sheet open={!isDesktop && detailsOpen && Boolean(selected)} onOpenChange={setDetailsOpen}>
        <SheetContent side="bottom" className="md:inset-x-auto md:top-2 md:right-2 md:bottom-2 md:max-h-none md:w-[440px] md:rounded-3xl" onOpenAutoFocus={(e) => e.preventDefault()}>
          <SheetTitle className="sr-only">Dettagli alimento</SheetTitle>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-3">
            {selected && (
              <ItemDetails
                key={selected.id}
                {...detailsFor(selected)}
                onAddAlternative={() => {
                  setDetailsOpen(false);
                  openPicker(selected.slot, "list", selected.id);
                }}
                onRemove={() => {
                  removeItem(selected);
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

      <FoodPicker
        key={`${picker.slot}-${picker.alternativeOf}-${picker.view}`}
        open={picker.open}
        onOpenChange={(open) => setPicker((p) => ({ ...p, open }))}
        foods={foods}
        target={pickerTarget}
        alternativeOf={picker.alternativeOf}
        initialView={picker.view}
        onAdd={addItems}
        onFoodCreated={(f) => setExtraFoods((list) => [...list.filter((x) => x.id !== f.id), f])}
      />

      <MealDialog
        open={mealDialog.open}
        onOpenChange={(open) => setMealDialog((m) => ({ ...m, open }))}
        meal={mealDialog.slot ? (mealDefs.find((m) => m.slot === mealDialog.slot) ?? null) : null}
        existing={mealDefs}
        multiDay={days.length > 1}
        onSubmit={submitMeal}
      />

      {copyDef && day && (
        <CopyMealDialog
          open={Boolean(copyMeal)}
          onOpenChange={(open) => !open && setCopyMeal(null)}
          mealName={mealLabel(copyDef)}
          fromDay={day.index}
          days={days}
          filledDays={new Set(plan.meals.filter((m) => m.slot === copyDef.slot).map((m) => m.day))}
          onConfirm={(to) => {
            dispatch({ type: "copy-meal", slot: copyDef.slot, from: day.index, to });
            setCopyMeal(null);
            toast.success(to.length === 1 ? "Pasto copiato su 1 giorno" : `Pasto copiato su ${to.length} giorni`, { action: { label: "Annulla", onClick: () => undo() } });
          }}
        />
      )}

      <NutritionPreview
        open={preview}
        onOpenChange={setPreview}
        plan={plan}
        clientName={clientName}
        sourceOf={sourceOf}
        onShare={() => {
          setPreview(false);
          setShare(true);
        }}
      />

      <ShareDialog
        open={share}
        onOpenChange={setShare}
        kind="nutrition"
        planId={plan.id}
        prepare={ensureSaved}
        body={exportBody}
        client={client}
        defaultMessage={shareMessage ?? DEFAULT_SHARE_MESSAGE.nutrition}
        fileBase={["Scheda alimentare", clientName, plan.name.trim()].filter(Boolean).join(" - ")}
        parts={nutritionImageParts(plan)}
        pdfStyles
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

/* --------------------------------- Days --------------------------------- */

function DaysList({
  days,
  counts,
  activeIndex,
  onSelect,
  onAdd,
  onRename,
  onDuplicate,
  onMove,
  onRemove,
}: {
  days: NutritionDay[];
  counts: Map<number, number>;
  activeIndex: number | null;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRename: (d: NutritionDay) => void;
  onDuplicate: (d: NutritionDay) => void;
  onMove: (d: NutritionDay, dir: -1 | 1) => void;
  onRemove: (d: NutritionDay) => void;
}) {
  const full = days.length >= MAX_DAYS;
  const countText = (n: number) => (n === 1 ? "1 alimento" : `${n} alimenti`);
  const menu = (d: NutritionDay, i: number) => (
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
      <DropdownMenuItem destructive onSelect={() => onRemove(d)} disabled={days.length <= 1}>
        <Trash2 /> Elimina giorno
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      <ul className="flex flex-col gap-1.5 max-lg:hidden">
        {days.map((d, i) => {
          const active = d.index === activeIndex;
          return (
            <li key={d.index} className={cn("flex items-center rounded-2xl border transition-colors", active ? "border-primary/40 bg-pale" : "bg-card hover:bg-muted")}>
              <button type="button" onClick={() => onSelect(d.index)} aria-current={active || undefined} className="flex min-w-0 flex-1 flex-col rounded-2xl px-3.5 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
                <span className={cn("truncate text-[14px] font-semibold", active && "text-forest")}>{d.name || `Giorno ${i + 1}`}</span>
                <span className="text-[12px] text-muted-foreground">{countText(counts.get(d.index) ?? 0)}</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="mr-1.5 shrink-0" aria-label={`Opzioni ${d.name}`}>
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

      <div className="flex items-center gap-2 lg:hidden">
        <div className="scrollbar-none -mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5" role="tablist" aria-label="Giorni della scheda">
          {days.map((d, i) => {
            const active = d.index === activeIndex;
            return (
              <div key={d.index} className={cn("flex shrink-0 items-center rounded-full border", active ? "border-primary bg-pale" : "bg-card")}>
                <button type="button" role="tab" aria-selected={active} onClick={() => onSelect(d.index)} className={cn("flex h-10 max-w-[200px] items-center gap-1.5 pl-3.5 text-[13.5px] font-semibold outline-none", active ? "pr-0.5" : "pr-3")}>
                  <span className={cn("truncate", active && "text-forest")}>{d.name || `Giorno ${i + 1}`}</span>
                  <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular">{counts.get(d.index) ?? 0}</span>
                </button>
                {active && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="grid size-9 place-items-center rounded-full text-forest" aria-label={`Opzioni ${d.name}`}>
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

function DayPresets({ current, onPick }: { current: number; onPick: (p: DaysPreset) => void }) {
  const options: { key: DaysPreset; label: string; hint: string; days: number }[] = [
    { key: "single", label: "Giornata tipo", hint: "Un solo giorno", days: 1 },
    { key: "training", label: "Allenamento / Riposo", hint: "2 giorni", days: 2 },
    { key: "week", label: "Settimana", hint: "Da lunedì a domenica", days: 7 },
  ];
  return (
    <div className="mt-3 rounded-2xl bg-muted p-3">
      <p className="text-[12.5px] font-semibold">Come vuoi organizzare i giorni?</p>
      <div className="mt-2 grid gap-1.5 max-lg:grid-cols-3 max-[420px]:grid-cols-1">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => onPick(o.key)}
            aria-pressed={current === o.days}
            className={cn("rounded-xl border bg-card px-3 py-2 text-left outline-none hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/30", current === o.days && "border-primary/50 bg-pale")}
          >
            <span className="block text-[13px] font-semibold">{o.label}</span>
            <span className="block text-[11.5px] text-muted-foreground">{o.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Totals ------------------------------ */

function DayTotals({
  items,
  sourceOf,
  targets,
  onTargets,
}: {
  items: MealEntry[];
  sourceOf: (id: string) => Food["source"] | undefined;
  targets: NutritionTargets;
  onTargets: (t: NutritionTargets) => void;
}) {
  const s = summarizeQuality(items, sourceOf);
  const n = (v: number, d = 0) => v.toLocaleString("it-IT", { maximumFractionDigits: d });
  return (
    <div className="mt-2 rounded-2xl bg-muted px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-[12.5px] font-semibold">{totalLabel(s)} del giorno</span>
        <TargetsPopover targets={targets} onChange={onTargets} />
      </div>
      {s.entries === 0 ? (
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Aggiungi alimenti ai pasti per vedere i totali.</p>
      ) : (
        <>
          <div className="mt-1 grid grid-cols-4 gap-1.5 text-center">
            {(
              [
                ["Calorie", n(s.kcal), "kcal", targets.kcal],
                ["Proteine", n(s.protein, 1), "g", targets.protein],
                ["Carboidrati", n(s.carbs, 1), "g", targets.carbs],
                ["Grassi", n(s.fat, 1), "g", targets.fat],
              ] as const
            ).map(([label, value, unit, target]) => (
              <div key={label} className="min-w-0 rounded-xl bg-card px-1 py-1.5">
                <div className="truncate text-[11px] text-muted-foreground">{label}</div>
                <div className="truncate text-[14px] font-semibold tabular">
                  {s.entries === s.unknown ? "n.d." : value}
                  {s.entries !== s.unknown && <span className="ml-0.5 text-[10.5px] font-normal text-muted-foreground">{unit}</span>}
                </div>
                {target !== null && <div className="truncate text-[10.5px] text-muted-foreground tabular" title="Obiettivo">su {n(target)}</div>}
              </div>
            ))}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground">
            {s.verified > 0 && <span>{s.verified} verificati</span>}
            {s.estimated > 0 && <span>{s.estimated} stimati</span>}
            {s.unknown > 0 && <span className="font-medium text-[#7a4a00]">{s.unknown === 1 ? "1 senza valori (escluso)" : `${s.unknown} senza valori (esclusi)`}</span>}
            {s.partial > 0 && <span>{s.partial === 1 ? "1 con valori parziali" : `${s.partial} con valori parziali`}</span>}
          </p>
        </>
      )}
    </div>
  );
}

function TargetsPopover({ targets, onChange }: { targets: NutritionTargets; onChange: (t: NutritionTargets) => void }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState({ kcal: "", protein: "", carbs: "", fat: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const f = (v: number | null) => (v === null ? "" : String(v));
      setDraft({ kcal: f(targets.kcal), protein: f(targets.protein), carbs: f(targets.carbs), fat: f(targets.fat) });
      setError(null);
    }
  }
  const apply = () => {
    const ranges = { kcal: [500, 8000], protein: [0, 500], carbs: [0, 1000], fat: [0, 400] } as const;
    const next = {} as NutritionTargets;
    for (const k of ["kcal", "protein", "carbs", "fat"] as const) {
      const v = parseDecimal(draft[k]);
      if (v !== null && (Number.isNaN(v) || v < ranges[k][0] || v > ranges[k][1])) return setError("Controlla i valori inseriti.");
      next[k] = v === null ? null : Math.round(v);
    }
    onChange(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-md text-[12px] font-semibold text-forest hover:underline">
          <Target className="size-3.5" /> {hasTargets(targets) ? "Obiettivi" : "Imposta obiettivi"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] p-4">
        <div className="text-[15px] font-semibold">Obiettivi giornalieri</div>
        <p className="mb-3 text-[12.5px] text-muted-foreground">Facoltativi, decisi da te: servono solo a confrontare i totali. Lascia vuoto ciò che non serve.</p>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["kcal", "Calorie (kcal)"],
              ["protein", "Proteine (g)"],
              ["carbs", "Carboidrati (g)"],
              ["fat", "Grassi (g)"],
            ] as const
          ).map(([k, l]) => (
            <Field key={k} label={l} htmlFor={`tg-${k}`}>
              <Input id={`tg-${k}`} inputMode="numeric" value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} placeholder="—" className="text-[16px] md:text-[14px]" />
            </Field>
          ))}
        </div>
        {error && <p className="mt-2 text-[12.5px] font-medium text-destructive">{error}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Annulla
          </Button>
          <Button size="sm" onClick={apply}>
            Applica
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------ Meals ------------------------------ */

function MealCard({
  def,
  items,
  foodById,
  selectedId,
  first,
  last,
  multiDay,
  onTime,
  onEdit,
  onAdd,
  onOpenItem,
  onMoveItem,
  onRemoveItem,
  onMove,
  onCopy,
  onClear,
  onRemove,
}: {
  def: MealDef;
  items: MealEntry[];
  foodById: Map<string, Food>;
  selectedId: string | null;
  first: boolean;
  last: boolean;
  multiDay: boolean;
  onTime: (time: string | null) => void;
  onEdit: () => void;
  onAdd: (view: "list" | "custom" | "recipe") => void;
  onOpenItem: (id: string) => void;
  onMoveItem: (id: string, dir: -1 | 1) => void;
  onRemoveItem: (item: MealEntry) => void;
  onMove: (dir: -1 | 1) => void;
  onCopy: () => void;
  onClear: () => void;
  onRemove: () => void;
}) {
  const name = mealLabel(def);
  const sourceOf = (id: string) => foodById.get(id)?.source;
  const s = summarizeQuality(items, sourceOf);
  const mainCount = items.filter((m) => !m.alternative).length;
  return (
    <section aria-label={name} className="rounded-3xl border bg-card p-3 shadow-card md:p-4" data-meal={def.slot}>
      <div className="flex items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pale text-forest max-[359px]:hidden" aria-hidden>
          <SlotIcon slot={def.slot} className="size-[18px]" />
        </span>
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30" aria-label={`Modifica il pasto ${name}`}>
          <span className="block truncate text-[16px] font-semibold">{name}</span>
          <span className="block truncate text-[12px] text-muted-foreground">{mainCount === 0 ? "Nessun alimento" : mainCount === 1 ? "1 alimento" : `${mainCount} alimenti`}</span>
        </button>
        <label className="shrink-0">
          <span className="sr-only">Orario di {name}</span>
          <input
            type="time"
            value={def.time ?? ""}
            onChange={(e) => onTime(e.target.value || null)}
            className="h-9 w-[92px] rounded-lg border bg-card px-2 text-[14px] tabular outline-none focus-visible:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/20"
          />
        </label>
        <Button size="round-sm" className="shrink-0 max-sm:hidden" onClick={() => onAdd("list")} aria-label={`Aggiungi alimento a ${name}`} title="Aggiungi alimento">
          <Plus strokeWidth={2.5} />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label={`Opzioni ${name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> Modifica pasto (nome, orario, note)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd("custom")}>
              <Plus /> Aggiungi alimento personalizzato
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd("recipe")}>
              <ChefHat /> Crea nuova ricetta
            </DropdownMenuItem>
            {multiDay && (
              <DropdownMenuItem onSelect={onCopy} disabled={items.length === 0}>
                <Copy /> Copia su altri giorni
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onMove(-1)} disabled={first}>
              <ArrowUp /> Sposta prima
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onMove(1)} disabled={last}>
              <ArrowDown /> Sposta dopo
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {multiDay && (
              <DropdownMenuItem onSelect={onClear} disabled={items.length === 0}>
                <Eraser /> Svuota in questo giorno
              </DropdownMenuItem>
            )}
            <DropdownMenuItem destructive onSelect={onRemove}>
              <Trash2 /> Elimina pasto
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(def.notes || def.preparation || def.imageUrl) && (
        <button type="button" onClick={onEdit} className="mt-2 flex w-full items-start gap-2 rounded-xl bg-muted px-3 py-2 text-left text-[12.5px] text-muted-foreground hover:bg-[#ececf0]">
          {def.imageUrl && <Thumb src={def.imageUrl} className="size-9 shrink-0 rounded-lg" contain sizes="36px" />}
          <span className="min-w-0 flex-1">
            {def.notes && <span className="line-clamp-2">{def.notes}</span>}
            {def.preparation && <span className="line-clamp-2"><span className="font-semibold text-foreground">Preparazione:</span> {def.preparation}</span>}
          </span>
        </button>
      )}

      {items.length > 0 && (
        <ol className="mt-3 flex flex-col gap-1.5" aria-label={`Alimenti di ${name}`}>
          {items.map((item, index) => (
            <ItemRow
              key={item.id}
              item={item}
              food={item.foodId ? foodById.get(item.foodId) : undefined}
              index={index}
              total={items.length}
              selected={selectedId === item.id}
              onOpen={() => onOpenItem(item.id)}
              onMove={(dir) => onMoveItem(item.id, dir)}
              onRemove={() => onRemoveItem(item)}
            />
          ))}
        </ol>
      )}

      <div className="mt-3 flex flex-col gap-2">
        <Button variant="outline" className="h-11 w-full rounded-2xl text-forest" onClick={() => onAdd("list")}>
          <Plus /> Aggiungi alimento
        </Button>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          <button type="button" onClick={() => onAdd("custom")} className="rounded-md px-1 py-1 text-[13px] font-medium text-forest hover:underline">
            + Aggiungi alimento personalizzato
          </button>
          <button type="button" onClick={() => onAdd("recipe")} className="rounded-md px-1 py-1 text-[13px] font-medium text-forest hover:underline">
            + Crea nuova ricetta
          </button>
        </div>
      </div>

      {s.entries > 0 && (
        <p className="mt-2 border-t pt-2 text-[12px] text-muted-foreground tabular">
          <span className="font-semibold text-foreground">{totalLabel(s)}:</span> {totalsText(s)}
          {s.unknown > 0 && ` · ${s.unknown} senza valori`}
        </p>
      )}
    </section>
  );
}

function ItemRow({
  item,
  food,
  index,
  total,
  selected,
  onOpen,
  onMove,
  onRemove,
}: {
  item: MealEntry;
  food: Food | undefined;
  index: number;
  total: number;
  selected: boolean;
  onOpen: () => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const quality = entryQuality(item, () => food?.source);
  const amount = formatAmount(item.amount, item.unit);
  const kcal = item.kcal === null ? null : `${item.kcal.toLocaleString("it-IT")} kcal`;
  const name = item.name || "Alimento";
  return (
    <li
      data-item-id={item.id}
      className={cn(
        "flex items-center gap-1 rounded-2xl border pr-1 transition-colors",
        item.alternative && "ml-5 border-dashed",
        selected ? "border-primary/50 bg-pale/70 ring-2 ring-primary/20" : "bg-card hover:bg-muted/60",
      )}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
        <Thumb src={item.imageUrl ?? food?.imageUrl} className="size-11 shrink-0 rounded-xl bg-muted" contain sizes="44px" />
        <span className="min-w-0 flex-1 leading-tight">
          {item.alternative && <span className="block text-[10.5px] font-bold tracking-wide text-forest uppercase">oppure</span>}
          <span className="block truncate text-[14.5px] font-semibold">{name}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground tabular">
            <span className="truncate">{[amount || "quantità libera", kcal].filter(Boolean).join(" · ")}</span>
            <QualityTag quality={quality} />
          </span>
          {item.notes && <span className="mt-0.5 block truncate text-[12px] text-muted-foreground/90 italic">{item.notes}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 lg:hidden" aria-hidden />
      </button>
      <div className="flex shrink-0 flex-col max-sm:hidden">
        <button type="button" onClick={() => onMove(-1)} disabled={index === 0} className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={`Sposta su ${name}`}>
          <ArrowUp className="size-4" />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={`Sposta giù ${name}`}>
          <ArrowDown className="size-4" />
        </button>
      </div>
      <button type="button" onClick={onRemove} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-danger-soft hover:text-destructive max-sm:hidden" aria-label={`Elimina ${name}`}>
        <Trash2 className="size-4" />
      </button>
    </li>
  );
}
