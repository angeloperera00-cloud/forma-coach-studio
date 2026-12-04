"use client";

import * as React from "react";

/**
 * Undo/redo for an editor reducer. Content actions are recorded; rapid edits of the same
 * field (typing) are merged into one step so "Annulla" undoes a whole word, not a letter.
 */
interface History<S> {
  past: S[];
  present: S;
  future: S[];
  lastKey: string | null;
  lastAt: number;
}

export type HistoryAction<A> = { type: "@undo" } | { type: "@redo" } | { type: "@reset"; state: unknown } | A;

const LIMIT = 60;
const MERGE_MS = 1200;

export function useHistoryReducer<S, A extends { type: string }>(
  reducer: (state: S, action: A) => S,
  init: () => S,
  /** Key of the edited field for merging, or null if the action is not an undoable content change. */
  keyOf: (action: A) => string | null,
  /** Parts of the state that undo must not touch (e.g. selection). */
  carry?: (from: S, to: S) => S,
) {
  const wrapped = React.useCallback(
    (h: History<S>, action: HistoryAction<A>): History<S> => {
      if (action.type === "@undo") {
        const prev = h.past.at(-1);
        if (prev === undefined) return h;
        const restored = carry ? carry(h.present, prev) : prev;
        return { past: h.past.slice(0, -1), present: restored, future: [h.present, ...h.future].slice(0, LIMIT), lastKey: null, lastAt: 0 };
      }
      if (action.type === "@redo") {
        const next = h.future[0];
        if (next === undefined) return h;
        const restored = carry ? carry(h.present, next) : next;
        return { past: [...h.past, h.present].slice(-LIMIT), present: restored, future: h.future.slice(1), lastKey: null, lastAt: 0 };
      }
      if (action.type === "@reset") return { past: [], present: (action as { state: S }).state, future: [], lastKey: null, lastAt: 0 };
      const a = action as A;
      const next = reducer(h.present, a);
      if (next === h.present) return h;
      const key = keyOf(a);
      if (key === null) return { ...h, present: next };
      const now = Date.now();
      const merge = key === h.lastKey && now - h.lastAt < MERGE_MS && !key.startsWith("!");
      return {
        past: merge ? h.past : [...h.past, h.present].slice(-LIMIT),
        present: next,
        future: [],
        lastKey: key,
        lastAt: now,
      };
    },
    [reducer, keyOf, carry],
  );
  const [h, dispatch] = React.useReducer(wrapped, undefined, () => ({ past: [], present: init(), future: [], lastKey: null, lastAt: 0 }));
  return {
    state: h.present,
    dispatch: dispatch as (action: HistoryAction<A>) => void,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    undo: React.useCallback(() => dispatch({ type: "@undo" }), []),
    redo: React.useCallback(() => dispatch({ type: "@redo" }), []),
  };
}

/** Ctrl/⌘+Z and Ctrl/⌘+Shift+Z (or Ctrl+Y), except while typing in a field (the browser handles that). */
export function useUndoShortcuts(undo: () => void, redo: () => void) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
}
