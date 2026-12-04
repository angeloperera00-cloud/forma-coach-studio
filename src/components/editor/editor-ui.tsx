"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { UserRoundPlus } from "lucide-react";
import type { ClientOption } from "@/lib/domain/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { ClientPicker } from "@/components/common/client-picker";
import { cn } from "@/lib/utils";

export function StepLabel({ n, done, children, id, className }: { n: number; done?: boolean; children: React.ReactNode; id?: string; className?: string }) {
  return (
    <h2 id={id} className={cn("mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted-foreground", className)}>
      <span className={cn("grid size-5 place-items-center rounded-full text-[11px] font-bold", done ? "bg-primary text-white" : "bg-muted text-muted-foreground")} aria-hidden>
        {n}
      </span>
      {children}
    </h2>
  );
}

export function StatusPill({ published }: { published: boolean }) {
  return <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold", published ? "bg-pale text-forest" : "bg-muted text-muted-foreground")}>{published ? "Attiva" : "Bozza"}</span>;
}

export interface TemplateItem {
  id: string;
  name: string;
  meta: string;
}

/** "Start from an existing sheet": a copy is created, the original never changes. */
export function TemplateStrip({ templates, onPick }: { templates: TemplateItem[]; onPick: (id: string) => void }) {
  return (
    <section className="mt-4 rounded-3xl bg-muted p-3 md:p-4" aria-labelledby="tpl-h">
      <h2 id="tpl-h" className="px-1 text-[14px] font-semibold">
        Vuoi partire da una scheda esistente?
      </h2>
      <p className="px-1 text-[12.5px] text-muted-foreground">Ne crei una copia da modificare: l&apos;originale non cambia.</p>
      <ul className="scrollbar-none mt-2.5 flex gap-2 overflow-x-auto pb-1">
        {templates.map((t) => (
          <li key={t.id} className="shrink-0">
            <button
              type="button"
              onClick={() => onPick(t.id)}
              className="flex w-56 flex-col items-start rounded-2xl border bg-card px-3.5 py-2.5 text-left outline-none hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/30"
            >
              <span className="w-full truncate text-[14px] font-semibold">{t.name}</span>
              <span className="w-full truncate text-[12px] text-muted-foreground">{t.meta}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DuplicateDialog({
  open,
  onOpenChange,
  clients,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clients: ClientOption[];
  busy: boolean;
  onConfirm: (clientId: string | null) => void;
}) {
  const [clientId, setClientId] = React.useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Duplica per un altro cliente</DialogTitle>
          <DialogDescription>Viene creata una copia della scheda (in bozza) per il cliente scelto. La scheda attuale non cambia.</DialogDescription>
        </DialogHeader>
        <ClientPicker clients={clients} value={clientId} onChange={setClientId} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Annulla
          </Button>
          <Button onClick={() => onConfirm(clientId)} loading={busy} disabled={!clientId}>
            {!busy && <UserRoundPlus />} Crea la copia
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Leaving an editor with changes that are not on the server yet:
 * - in-app links: save first, then navigate; if saving fails, ask before leaving
 * - reload/close: browser confirmation (the local draft is kept in any case)
 */
export function useSaveBeforeLeave(dirty: boolean, saveNow: () => Promise<unknown>) {
  const router = useRouter();
  const [failedHref, setFailedHref] = React.useState<string | null>(null);
  const state = React.useRef({ dirty, saveNow });
  React.useEffect(() => {
    state.current = { dirty, saveNow };
  });

  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!state.current.dirty) return;
      void state.current.saveNow();
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!state.current.dirty || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      const href = url.pathname + url.search + url.hash;
      void (async () => {
        const ok = await state.current.saveNow();
        if (ok) router.push(href);
        else setFailedHref(href);
      })();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [router]);

  return (
    <AlertDialog open={failedHref !== null} onOpenChange={(o) => !o && setFailedHref(null)}>
      <AlertDialogContent>
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>Impossibile salvare. Riprova.</AlertDialogTitle>
          <AlertDialogDescription>Le ultime modifiche non sono state salvate sul server: restano solo su questo dispositivo come bozza. Vuoi uscire comunque?</AlertDialogDescription>
        </div>
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel>Resta qui</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            onClick={() => {
              const href = failedHref;
              state.current.dirty = false;
              setFailedHref(null);
              if (href) router.push(href);
            }}
          >
            Esci comunque
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
