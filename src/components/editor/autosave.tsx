"use client";

import * as React from "react";
import { Check, CloudOff, History, Loader2, PencilLine } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Autosave for the sheet editors.
 * - Every change is kept in this browser right away (localStorage), so a refresh or a crash never loses work.
 * - The sheet is saved on the server shortly after the coach stops editing; saves never overlap
 *   (a change made while saving is saved right after), so there are no duplicate submissions.
 */
export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error" | "recovered";

export type SaveResult<T> = { ok: true; value: T } | { ok: false; error: string };

interface Options<T> {
  kind: "workout" | "nutrition";
  id: string;
  value: T;
  snapshot: (value: T) => string;
  /** Snapshot already stored on the server (null for a sheet never saved). */
  initialSaved: string | null;
  /** Server autosave starts only when true (e.g. a new sheet with some content). */
  enabled: boolean;
  save: (value: T) => Promise<SaveResult<T>>;
  onSaved?: (saved: T) => void;
  delay?: number;
}

const draftKey = (kind: string, id: string) => `tonia:draft:${kind}:${id}`;

export interface StoredDraft<T> {
  v: 1;
  at: number;
  /** updatedAt of the server version the draft started from */
  base: string | null;
  value: T;
}

export function readDraft<T>(kind: string, id: string): StoredDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(draftKey(kind, id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    return parsed?.v === 1 && parsed.value ? parsed : null;
  } catch {
    return null;
  }
}

export function clearDraft(kind: string, id: string) {
  try {
    window.localStorage.removeItem(draftKey(kind, id));
  } catch {
    /* storage unavailable */
  }
}

function writeDraft<T>(kind: string, id: string, base: string | null, value: T) {
  try {
    window.localStorage.setItem(draftKey(kind, id), JSON.stringify({ v: 1, at: Date.now(), base, value } satisfies StoredDraft<T>));
  } catch {
    /* storage full or unavailable: the server autosave still runs */
  }
}

export function useAutosave<T extends { updatedAt?: string }>({ kind, id, value, snapshot, initialSaved, enabled, save, onSaved, delay = 1200 }: Options<T>) {
  const [status, setStatus] = React.useState<SaveStatus>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  // Snapshot of what the server has: state for rendering, ref for the async save loop.
  const [savedSnapshot, setSavedSnapshot] = React.useState<string | null>(initialSaved);

  const savedSnap = React.useRef<string | null>(initialSaved);
  const latest = React.useRef(value);
  const inFlight = React.useRef<Promise<T | null> | null>(null);
  const timer = React.useRef<number | null>(null);
  const baseRef = React.useRef<string | null>(value.updatedAt ?? null);
  const fns = React.useRef({ save, onSaved, snapshot });
  React.useEffect(() => {
    fns.current = { save, onSaved, snapshot };
  });

  const snap = snapshot(value);
  const dirty = snap !== savedSnapshot;

  /** One request; resolves with the saved value, or null on error. */
  const saveOnce = React.useCallback(async (): Promise<T | null> => {
    const sending = latest.current;
    const sentSnap = fns.current.snapshot(sending);
    if (sentSnap === savedSnap.current) {
      setStatus((s) => (s === "recovered" ? s : "saved"));
      return sending;
    }
    setStatus("saving");
    setError(null);
    try {
      const res = await fns.current.save(sending);
      if (!res.ok) {
        setStatus("error");
        setError(res.error);
        return null;
      }
      savedSnap.current = sentSnap;
      setSavedSnapshot(sentSnap);
      baseRef.current = res.value.updatedAt ?? baseRef.current;
      setSavedAt(Date.now());
      fns.current.onSaved?.(res.value);
      if (fns.current.snapshot(latest.current) === sentSnap) {
        clearDraft(kind, id);
        setStatus("saved");
      } else setStatus("pending");
      return res.value;
    } catch {
      setStatus("error");
      setError("Connessione assente o server non raggiungibile.");
      return null;
    }
  }, [kind, id]);

  /** Saves until the server has the latest content (changes made during a save are saved too). Never runs two requests at once. */
  const run = React.useCallback(async (): Promise<T | null> => {
    while (inFlight.current) await inFlight.current;
    let result: T | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const p = saveOnce();
      inFlight.current = p;
      try {
        result = await p;
      } finally {
        inFlight.current = null;
      }
      if (!result || fns.current.snapshot(latest.current) === savedSnap.current) break;
    }
    return result;
  }, [saveOnce]);

  // Keep a local copy and schedule the server save after each change.
  React.useEffect(() => {
    latest.current = value;
    if (!dirty) return;
    writeDraft(kind, id, baseRef.current, value);
    if (!enabled) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void run(), delay);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [snap, dirty, enabled, kind, id, delay, run, value]);

  // Save when the tab is hidden (phone locked, app switched).
  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && enabled && fns.current.snapshot(latest.current) !== savedSnap.current) void run();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [enabled, run]);

  /** Immediate save (manual "Salva", before sharing or previewing). */
  const saveNow = React.useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    return run();
  }, [run]);

  const markRecovered = React.useCallback(() => setStatus("recovered"), []);

  // Unsaved changes waiting for the debounce are shown as "pending" (derived, no extra render).
  const shown: SaveStatus = dirty && enabled && (status === "idle" || status === "saved") ? "pending" : status;

  return { status: shown, error, savedAt, dirty: dirty || status === "saving", saveNow, markRecovered };
}

export const SAVE_MESSAGES: Record<SaveStatus, string> = {
  idle: "",
  pending: "Modifiche non ancora salvate…",
  saving: "Salvataggio in corso…",
  saved: "Tutte le modifiche sono state salvate.",
  error: "Impossibile salvare. Riprova.",
  recovered: "Bozza recuperata.",
};

/** Visible save state. Announced politely to screen readers. */
export function SaveIndicator({ status, error, onRetry, className, compact }: { status: SaveStatus; error?: string | null; onRetry?: () => void; className?: string; compact?: boolean }) {
  if (status === "idle") return <span className={cn("sr-only", className)} role="status" aria-live="polite" />;
  const Icon = status === "saving" ? Loader2 : status === "pending" ? PencilLine : status === "saved" ? Check : status === "recovered" ? History : CloudOff;
  return (
    <div
      role="status"
      aria-live="polite"
      data-save-status={status}
      title={status === "error" && error ? error : undefined}
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium",
        status === "error" ? "text-destructive" : status === "saved" ? "text-forest" : "text-muted-foreground",
        className,
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", status === "saving" && "animate-spin")} aria-hidden />
      <span className={cn("truncate", compact && "max-sm:sr-only")}>{SAVE_MESSAGES[status]}</span>
      {status === "error" && onRetry && (
        <button type="button" onClick={onRetry} className="shrink-0 rounded-md px-1.5 py-0.5 font-semibold underline underline-offset-2 hover:bg-danger-soft">
          Riprova
        </button>
      )}
    </div>
  );
}
