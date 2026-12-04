"use client";

import * as React from "react";
import type { CoachProfile, WorkoutDay, WorkoutExercise, WorkoutPlan } from "@/lib/domain/types";
import { emptyDay, normalizeSupersets, reindexDays, sortDays } from "@/lib/domain/workout";
import { MAX_DAYS } from "@/lib/domain/constants";
import { uuid } from "@/lib/id";
import { moveItem } from "@/lib/utils";
import type { WorkoutPlanInput } from "@/lib/domain/schemas";
import { useHistoryReducer } from "@/components/editor/use-history";

export type Defaults = Pick<CoachProfile, "defaultSets" | "defaultReps" | "defaultRestSeconds">;

export interface EditorState {
  plan: WorkoutPlan;
  dayId: string | null;
  exerciseId: string | null;
}

type DayPatch = Partial<Pick<WorkoutDay, "title" | "notes">>;
export type ExercisePatch = Partial<Omit<WorkoutExercise, "id">>;

export type Action =
  | { type: "meta"; patch: Partial<Pick<WorkoutPlan, "name" | "clientId" | "notes">> }
  | { type: "status"; status: WorkoutPlan["status"] }
  | { type: "select-day"; id: string }
  | { type: "add-day"; id: string }
  | { type: "update-day"; id: string; patch: DayPatch }
  | { type: "duplicate-day"; id: string; newId: string }
  | { type: "remove-day"; id: string }
  | { type: "move-day"; id: string; dir: -1 | 1 }
  | { type: "select-exercise"; id: string | null }
  | { type: "add-exercise"; exerciseId: string; defaults: Defaults; newId: string }
  | { type: "update-exercise"; id: string; patch: ExercisePatch }
  | { type: "remove-exercise"; id: string }
  | { type: "duplicate-exercise"; id: string; newId: string }
  | { type: "move-exercise"; from: number; to: number }
  | { type: "link-next"; id: string }
  | { type: "unlink"; id: string }
  | { type: "replace-plan"; plan: WorkoutPlan }
  | { type: "server-saved"; plan: WorkoutPlan };

/** What is saved: everything the coach edits (status included). */
export function contentSnapshot(plan: WorkoutPlan) {
  return JSON.stringify({ c: plan.clientId, n: plan.name, o: plan.notes, s: plan.status, d: sortDays(plan.days) });
}

function mapActiveDay(state: EditorState, fn: (day: WorkoutDay) => WorkoutDay): EditorState {
  return { ...state, plan: { ...state.plan, days: state.plan.days.map((d) => (d.id === state.dayId ? fn(d) : d)) } };
}

function withExercises(state: EditorState, fn: (list: WorkoutExercise[]) => WorkoutExercise[]): EditorState {
  return mapActiveDay(state, (d) => ({ ...d, exercises: normalizeSupersets(fn(d.exercises)) }));
}

function copyExercises(list: WorkoutExercise[]) {
  const groups = new Map<string, string>();
  return list.map((e) => {
    let supersetId: string | null = null;
    if (e.supersetId) {
      if (!groups.has(e.supersetId)) groups.set(e.supersetId, uuid());
      supersetId = groups.get(e.supersetId)!;
    }
    return { ...e, id: uuid(), supersetId };
  });
}

function ordered(plan: WorkoutPlan) {
  return sortDays(plan.days);
}

export function reducer(state: EditorState, action: Action): EditorState {
  const days = ordered(state.plan);
  switch (action.type) {
    case "meta":
      return { ...state, plan: { ...state.plan, ...action.patch } };
    case "status":
      return { ...state, plan: { ...state.plan, status: action.status } };
    case "select-day":
      return { ...state, dayId: action.id, exerciseId: null };
    case "add-day": {
      if (days.length >= MAX_DAYS) return state;
      const day = emptyDay(days.length);
      day.id = action.id;
      return { ...state, dayId: day.id, exerciseId: null, plan: { ...state.plan, days: [...days, day] } };
    }
    case "update-day":
      return { ...state, plan: { ...state.plan, days: state.plan.days.map((d) => (d.id === action.id ? { ...d, ...action.patch } : d)) } };
    case "duplicate-day": {
      if (days.length >= MAX_DAYS) return state;
      const i = days.findIndex((d) => d.id === action.id);
      if (i < 0) return state;
      const src = days[i];
      const copy: WorkoutDay = { ...src, id: action.newId, title: src.title ? `${src.title} (copia)`.slice(0, 80) : null, exercises: copyExercises(src.exercises) };
      const next = [...days.slice(0, i + 1), copy, ...days.slice(i + 1)];
      return { ...state, dayId: copy.id, exerciseId: null, plan: { ...state.plan, days: reindexDays(next) } };
    }
    case "remove-day": {
      const i = days.findIndex((d) => d.id === action.id);
      if (i < 0) return state;
      const next = reindexDays(days.filter((d) => d.id !== action.id));
      const dayId = state.dayId === action.id ? (next[Math.min(i, next.length - 1)]?.id ?? null) : state.dayId;
      return { ...state, dayId, exerciseId: state.dayId === action.id ? null : state.exerciseId, plan: { ...state.plan, days: next } };
    }
    case "move-day": {
      const i = days.findIndex((d) => d.id === action.id);
      const j = i + action.dir;
      if (i < 0 || j < 0 || j >= days.length) return state;
      return { ...state, plan: { ...state.plan, days: reindexDays(moveItem(days, i, j)) } };
    }
    case "select-exercise":
      return { ...state, exerciseId: action.id };
    case "add-exercise": {
      let next = state;
      if (!state.dayId || !days.some((d) => d.id === state.dayId)) {
        if (days.length === 0) next = reducer(state, { type: "add-day", id: uuid() });
        else next = { ...state, dayId: days[0].id };
      }
      const ex: WorkoutExercise = {
        id: action.newId,
        exerciseId: action.exerciseId,
        sets: action.defaults.defaultSets,
        reps: action.defaults.defaultReps,
        restSeconds: action.defaults.defaultRestSeconds,
        weightKg: null,
        tempo: null,
        notes: null,
        supersetId: null,
        rpe: null,
        rir: null,
      };
      return { ...withExercises(next, (list) => [...list, ex]), exerciseId: ex.id };
    }
    case "update-exercise":
      return withExercises(state, (list) => list.map((e) => (e.id === action.id ? { ...e, ...action.patch } : e)));
    case "remove-exercise": {
      const day = days.find((d) => d.id === state.dayId);
      const i = day?.exercises.findIndex((e) => e.id === action.id) ?? -1;
      const after = withExercises(state, (list) => list.filter((e) => e.id !== action.id));
      const rest = day?.exercises.filter((e) => e.id !== action.id) ?? [];
      const exerciseId = state.exerciseId === action.id ? (rest[Math.min(Math.max(i, 0), rest.length - 1)]?.id ?? null) : state.exerciseId;
      return { ...after, exerciseId };
    }
    case "duplicate-exercise":
      return {
        ...withExercises(state, (list) => {
          const i = list.findIndex((e) => e.id === action.id);
          if (i < 0) return list;
          const copy = list.slice();
          copy.splice(i + 1, 0, { ...list[i], id: action.newId, supersetId: null });
          return copy;
        }),
        exerciseId: action.newId,
      };
    case "move-exercise":
      return withExercises(state, (list) => moveItem(list, action.from, action.to));
    case "link-next":
      return withExercises(state, (list) => {
        const i = list.findIndex((e) => e.id === action.id);
        if (i < 0 || i === list.length - 1) return list;
        const group = list[i].supersetId ?? list[i + 1].supersetId ?? uuid();
        const nextGroup = list[i + 1].supersetId;
        return list.map((e, k) => (k === i || k === i + 1 || (nextGroup && e.supersetId === nextGroup) ? { ...e, supersetId: group } : e));
      });
    case "unlink":
      return withExercises(state, (list) => list.map((e) => (e.id === action.id ? { ...e, supersetId: null } : e)));
    case "replace-plan": {
      const plan = { ...action.plan, days: reindexDays(sortDays(action.plan.days)) };
      return { plan, dayId: plan.days[0]?.id ?? null, exerciseId: null };
    }
    case "server-saved":
      // Only server bookkeeping: the content on screen may already be newer than what was saved.
      return { ...state, plan: { ...state.plan, updatedAt: action.plan.updatedAt, publishedAt: action.plan.publishedAt, createdAt: action.plan.createdAt } };
  }
}

/** Undo groups: typing in the same field merges; structural changes are separate steps; selection is not undoable. */
function undoKey(a: Action): string | null {
  switch (a.type) {
    case "meta":
      return `meta:${Object.keys(a.patch).join(",")}`;
    case "update-day":
      return `day:${a.id}:${Object.keys(a.patch).join(",")}`;
    case "update-exercise":
      return `ex:${a.id}:${Object.keys(a.patch).join(",")}`;
    case "select-day":
    case "select-exercise":
    case "server-saved":
    case "status":
      return null;
    default:
      return `!${a.type}`;
  }
}

/** Undo restores content, but keeps the current selection (when it still exists) and server bookkeeping. */
function carry(from: EditorState, to: EditorState): EditorState {
  const dayExists = to.plan.days.some((d) => d.id === from.dayId);
  const dayId = dayExists ? from.dayId : (to.dayId ?? sortDays(to.plan.days)[0]?.id ?? null);
  const day = to.plan.days.find((d) => d.id === dayId);
  const exerciseId = day?.exercises.some((e) => e.id === from.exerciseId) ? from.exerciseId : (to.exerciseId && day?.exercises.some((e) => e.id === to.exerciseId) ? to.exerciseId : null);
  return {
    plan: { ...to.plan, status: from.plan.status, updatedAt: from.plan.updatedAt, publishedAt: from.plan.publishedAt },
    dayId,
    exerciseId,
  };
}

export function useWorkoutEditor(initial: WorkoutPlan) {
  const h = useHistoryReducer<EditorState, Action>(
    reducer,
    () => {
      const plan = { ...initial, days: reindexDays(sortDays(initial.days)) };
      return { plan, dayId: plan.days[0]?.id ?? null, exerciseId: null };
    },
    undoKey,
    carry,
  );
  const days = React.useMemo(() => sortDays(h.state.plan.days), [h.state.plan.days]);
  const day = days.find((d) => d.id === h.state.dayId) ?? null;
  const exercise = day?.exercises.find((e) => e.id === h.state.exerciseId) ?? null;
  return { ...h, days, day, exercise };
}

export function toWorkoutInput(plan: WorkoutPlan): WorkoutPlanInput {
  return {
    id: plan.id,
    clientId: plan.clientId,
    name: plan.name.trim() || "Scheda senza nome",
    status: plan.status === "published" ? "published" : "draft",
    notes: plan.notes?.trim() || null,
    days: reindexDays(sortDays(plan.days)).map((d) => ({
      id: d.id,
      weekday: d.weekday,
      title: d.title?.trim() || null,
      category: d.category,
      goal: d.goal,
      durationMinutes: d.durationMinutes,
      notes: d.notes?.trim() || null,
      exercises: d.exercises.map((e) => ({
        id: e.id,
        exerciseId: e.exerciseId,
        sets: e.sets,
        reps: e.reps.trim() || "10",
        restSeconds: e.restSeconds,
        weightKg: e.weightKg,
        tempo: e.tempo?.trim() || null,
        notes: e.notes?.trim() || null,
        supersetId: e.supersetId,
        rpe: e.rpe,
        rir: e.rir,
      })),
    })),
  };
}
