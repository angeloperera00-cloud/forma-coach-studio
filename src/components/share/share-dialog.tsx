"use client";

import * as React from "react";
import { toast } from "sonner";
import { Check, ClipboardCopy, Download, FileText, Images, Info, Loader2, MessageCircle, RotateCcw, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { whatsappLink, whatsappNumber } from "@/lib/whatsapp";
import { saveShareMessageAction } from "@/lib/actions/account";
import type { ImagePart } from "@/lib/export/parts";
import { cn } from "@/lib/utils";

export type PdfStyle = "simple" | "images";
type ImageFormat = "jpg" | "png";

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "workout" | "nutrition";
  planId: string;
  /** Saves the sheet first (returns false if it could not be saved). */
  prepare: () => Promise<boolean>;
  /** Body sent to the export endpoints (the sheet exactly as on screen). */
  body: () => unknown;
  client: { firstName: string; lastName: string; phone: string | null } | null;
  defaultMessage: string;
  /** Base for file names, e.g. "Scheda allenamento - Giulia Rossi" */
  fileBase: string;
  /** Images to produce (e.g. one per day). Empty → no image options. */
  parts: ImagePart[];
  /** Offer the two PDF layouts (workouts). */
  pdfStyles?: boolean;
  /** Only images (e.g. a single exercise). */
  imagesOnly?: boolean;
  title?: string;
}

type Prepared = { files: File[]; key: string } | null;
type Outcome = { type: "shared" | "fallback" | "downloaded"; what: "pdf" | "images"; chatUrl?: string; blocked?: boolean };

/**
 * The system share sheet is used on phones and tablets only. On computers (where Chrome/Safari also
 * expose navigator.share, but WhatsApp Web is not a share target) the files are downloaded and
 * WhatsApp Web is opened instead, as the dialog explains.
 */
const isHandheld = () => {
  const ua = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  if (ua.userAgentData?.mobile) return true;
  return window.matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0;
};

const supportsFileShare = (files: File[]) => {
  try {
    return typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function" && isHandheld() && navigator.canShare({ files });
  } catch {
    return false;
  }
};

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 110);

async function fetchFile(url: string, body: unknown, name: string, type: string): Promise<File> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Generazione non riuscita");
  const blob = await res.blob();
  return new File([blob], name, { type });
}

function downloadFiles(files: File[]) {
  files.forEach((file, i) => {
    window.setTimeout(() => {
      const href = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = href;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 15_000);
    }, i * 350);
  });
}

/**
 * "Condividi su WhatsApp": files are prepared as soon as the dialog opens, so the share sheet can
 * open directly from the tap (browsers require it). Nothing is ever sent automatically and the
 * app never claims a message was delivered: WhatsApp does not tell us.
 */
export function ShareDialog(props: ShareDialogProps) {
  const { open, onOpenChange, kind, planId, prepare, body, client, defaultMessage, fileBase, parts, pdfStyles, imagesOnly, title } = props;
  const [message, setMessage] = React.useState(defaultMessage);
  const [style, setStyle] = React.useState<PdfStyle>("images");
  const [format, setFormat] = React.useState<ImageFormat>("jpg");
  const [pdf, setPdf] = React.useState<Prepared>(null);
  const [images, setImages] = React.useState<Prepared>(null);
  const [busy, setBusy] = React.useState<{ pdf: boolean; images: boolean }>({ pdf: false, images: false });
  const [failed, setFailed] = React.useState<{ pdf?: string; images?: string }>({});
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const [savingDefault, setSavingDefault] = React.useState(false);
  const bodyRef = React.useRef<unknown>(null);
  const runId = React.useRef(0);

  const pdfKey = `${style}`;
  const imagesKey = `${format}:${parts.map((p) => p.query).join("|")}`;
  const hasPhone = Boolean(whatsappNumber(client?.phone));

  const makePdf = React.useCallback(async (run: number, key: string) => {
    setBusy((b) => ({ ...b, pdf: true }));
    setFailed((f) => ({ ...f, pdf: undefined }));
    try {
      const file = await fetchFile(`/api/pdf/${kind}/${planId}${pdfStyles ? `?style=${key}` : ""}`, bodyRef.current, `${safe(fileBase)}.pdf`, "application/pdf");
      if (runId.current === run) setPdf({ files: [file], key });
    } catch (e) {
      if (runId.current === run) setFailed((f) => ({ ...f, pdf: e instanceof Error ? e.message : "Generazione non riuscita" }));
    } finally {
      if (runId.current === run) setBusy((b) => ({ ...b, pdf: false }));
    }
  }, [kind, planId, pdfStyles, fileBase]);

  const makeImages = React.useCallback(async (run: number, key: string) => {
    if (parts.length === 0) return;
    setBusy((b) => ({ ...b, images: true }));
    setFailed((f) => ({ ...f, images: undefined }));
    try {
      const ext = key.startsWith("png") ? "png" : "jpg";
      const files: File[] = [];
      for (const part of parts) {
        const name = parts.length > 1 ? `${safe(fileBase)} - ${safe(part.label)}.${ext}` : `${safe(fileBase)}.${ext}`;
        files.push(await fetchFile(`/api/image/${kind}/${planId}?format=${ext}&${part.query}`, bodyRef.current, name, ext === "png" ? "image/png" : "image/jpeg"));
        if (runId.current !== run) return;
      }
      setImages({ files, key });
    } catch (e) {
      if (runId.current === run) setFailed((f) => ({ ...f, images: e instanceof Error ? e.message : "Generazione non riuscita" }));
    } finally {
      if (runId.current === run) setBusy((b) => ({ ...b, images: false }));
    }
  }, [kind, planId, parts, fileBase]);

  // On open: save, then prepare the files in the background.
  React.useEffect(() => {
    if (!open) return;
    const runs = runId;
    const run = ++runs.current;
    setOutcome(null);
    setMessage(defaultMessage);
    setPdf(null);
    setImages(null);
    void (async () => {
      const ok = await prepare();
      if (runId.current !== run) return;
      if (!ok) toast.warning("La scheda non è stata salvata: i file vengono comunque creati con i dati che vedi.");
      bodyRef.current = body();
      if (!imagesOnly) await makePdf(run, pdfKey);
      await makeImages(run, imagesKey);
    })();
    return () => {
      runs.current++;
    };
    // Prepared once per opening; option changes regenerate below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const regenerate = (what: "pdf" | "images", key: string) => {
    if (!bodyRef.current) return;
    const run = runId.current;
    if (what === "pdf") {
      setPdf(null);
      void makePdf(run, key);
    } else {
      setImages(null);
      void makeImages(run, key);
    }
  };

  const share = async (what: "pdf" | "images") => {
    const prepared = what === "pdf" ? pdf : images;
    if (!prepared) return;
    const files = prepared.files;
    if (supportsFileShare(files)) {
      try {
        // Called straight from the tap: the files are already in memory.
        await navigator.share({ files, text: message, title: fileBase });
        setOutcome({ type: "shared", what });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed by the user
        fallback(what, files);
      }
      return;
    }
    fallback(what, files);
  };

  const fallback = (what: "pdf" | "images", files: File[]) => {
    downloadFiles(files);
    const chatUrl = whatsappLink(message, client?.phone);
    // With "noopener" browsers return null even on success, so the popup is opened without it and detached by hand.
    const win = window.open(chatUrl, "_blank");
    if (win) win.opener = null;
    setOutcome({ type: "fallback", what, chatUrl, blocked: !win });
  };

  const download = (what: "pdf" | "images") => {
    const prepared = what === "pdf" ? pdf : images;
    if (!prepared) return;
    downloadFiles(prepared.files);
    setOutcome({ type: "downloaded", what });
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Messaggio copiato");
    } catch {
      toast.error("Copia non riuscita: seleziona il testo e copialo a mano.");
    }
  };

  const saveDefault = async () => {
    setSavingDefault(true);
    const res = await saveShareMessageAction(kind, message.trim() || null);
    setSavingDefault(false);
    if (res.ok) toast.success("Messaggio salvato come predefinito");
    else toast.error(res.error);
  };

  const imageCount = parts.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-w-xl flex-col gap-0 overflow-hidden p-0",
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[94dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none",
        )}
      >
        <div className="border-b px-5 pt-5 pb-4 pr-14">
          <DialogTitle className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-full bg-whatsapp text-whatsapp-foreground">
              <MessageCircle className="size-[18px]" />
            </span>
            {title ?? "Condividi su WhatsApp"}
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-[13px]">
            {client ? `Per ${client.firstName} ${client.lastName}` : "Nessun cliente selezionato"}
            {client && !hasPhone && " · numero WhatsApp non inserito: sceglierai la chat in WhatsApp"}
          </DialogDescription>
        </div>

        <div className="scrollbar-thin grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-5 py-4">
          {outcome && <OutcomeNote outcome={outcome} onCopy={copyMessage} />}

          {!imagesOnly && (
            <section className="grid gap-2.5" aria-labelledby="share-pdf">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="share-pdf" className="flex items-center gap-2 text-[14.5px] font-semibold">
                  <FileText className="size-4 text-forest" /> PDF
                </h3>
                {pdfStyles && (
                  <Segmented
                    aria-label="Stile del PDF"
                    size="sm"
                    value={style}
                    onValueChange={(v) => {
                      setStyle(v);
                      regenerate("pdf", v);
                    }}
                    options={[
                      { value: "images", label: "Scheda con immagini" },
                      { value: "simple", label: "Scheda semplice" },
                    ]}
                  />
                )}
              </div>
              <FileStatus busy={busy.pdf} error={failed.pdf} ready={Boolean(pdf)} readyText="PDF pronto (A4)" onRetry={() => regenerate("pdf", pdfKey)} />
              <div className="grid gap-2 min-[420px]:grid-cols-2">
                <Button variant="whatsapp" className="h-12 rounded-2xl text-[15px]" disabled={!pdf} onClick={() => share("pdf")}>
                  <Send /> Invia PDF
                </Button>
                <Button variant="outline" className="h-12 rounded-2xl" disabled={!pdf} onClick={() => download("pdf")}>
                  <Download /> Scarica PDF
                </Button>
              </div>
            </section>
          )}

          {imageCount > 0 && (
            <section className="grid gap-2.5" aria-labelledby="share-img">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="share-img" className="flex items-center gap-2 text-[14.5px] font-semibold">
                  <Images className="size-4 text-forest" /> {imageCount === 1 ? "Immagine" : `Immagini (${imageCount})`}
                </h3>
                <Segmented
                  aria-label="Formato immagine"
                  size="sm"
                  value={format}
                  onValueChange={(v) => {
                    setFormat(v);
                    regenerate("images", `${v}:${parts.map((p) => p.query).join("|")}`);
                  }}
                  options={[
                    { value: "jpg", label: "JPG" },
                    { value: "png", label: "PNG" },
                  ]}
                />
              </div>
              {imageCount > 1 && <p className="text-[12.5px] text-muted-foreground">{parts.map((p) => p.label).join(" · ")}</p>}
              <FileStatus busy={busy.images} error={failed.images} ready={Boolean(images)} readyText={imageCount === 1 ? "Immagine pronta" : `${imageCount} immagini pronte`} onRetry={() => regenerate("images", imagesKey)} />
              <div className="grid gap-2 min-[420px]:grid-cols-2">
                <Button variant="whatsapp" className="h-12 rounded-2xl text-[15px]" disabled={!images} onClick={() => share("images")}>
                  <Send /> {imageCount === 1 ? "Invia immagine" : "Invia immagini"}
                </Button>
                <Button variant="outline" className="h-12 rounded-2xl" disabled={!images} onClick={() => download("images")}>
                  <Download /> {imageCount === 1 ? "Scarica immagine" : "Scarica immagini"}
                </Button>
              </div>
            </section>
          )}

          <section className="grid gap-2" aria-labelledby="share-msg">
            <div className="flex items-center justify-between gap-2">
              <h3 id="share-msg" className="text-[14.5px] font-semibold">
                Messaggio
              </h3>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => setMessage(defaultMessage)} disabled={message === defaultMessage} aria-label="Ripristina il messaggio">
                  <RotateCcw />
                </Button>
                <Button variant="ghost" size="sm" onClick={copyMessage}>
                  <ClipboardCopy /> Copia
                </Button>
              </div>
            </div>
            <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={600} className="text-[16px] md:text-[14px]" aria-labelledby="share-msg" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="link" size="sm" onClick={saveDefault} disabled={savingDefault || !message.trim()}>
                {savingDefault ? "Salvataggio…" : "Usa sempre questo messaggio"}
              </Button>
              <a href={whatsappLink(message, client?.phone)} target="_blank" rel="noopener noreferrer" className="text-[13px] font-medium text-forest underline-offset-2 hover:underline">
                Apri solo la chat con il messaggio
              </a>
            </div>
          </section>

          <p className="flex gap-2 rounded-2xl bg-muted px-3.5 py-3 text-[12.5px] leading-snug text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            Sul telefono “Invia” apre il pannello di condivisione: scegli WhatsApp e la chat. Sul computer i file vengono scaricati e si apre WhatsApp Web con il messaggio: allega i file con la graffetta 📎 e invia.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FileStatus({ busy, error, ready, readyText, onRetry }: { busy: boolean; error?: string; ready: boolean; readyText: string; onRetry: () => void }) {
  if (busy)
    return (
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" /> Preparazione dei file…
      </p>
    );
  if (error)
    return (
      <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-destructive" role="alert">
        Impossibile creare il file. {error}
        <button type="button" onClick={onRetry} className="underline underline-offset-2">
          Riprova
        </button>
      </p>
    );
  if (ready)
    return (
      <p className="flex items-center gap-2 text-[13px] text-forest" role="status">
        <Check className="size-4" /> {readyText}
      </p>
    );
  return null;
}

function OutcomeNote({ outcome, onCopy }: { outcome: Outcome; onCopy: () => void }) {
  const files = outcome.what === "pdf" ? "il PDF" : "le immagini";
  return (
    <div role="status" className="rounded-2xl border border-[#bfe6cc] bg-[#effaf3] px-4 py-3 text-[13.5px] leading-snug text-[#0b3b1f]">
      {outcome.type === "shared" && (
        <>
          <strong className="font-semibold">Pannello di condivisione completato.</strong> Controlla in WhatsApp che il messaggio sia partito. Se il testo non compare,{" "}
          <button type="button" onClick={onCopy} className="font-semibold underline underline-offset-2">
            copia il messaggio
          </button>{" "}
          e incollalo nella chat.
        </>
      )}
      {outcome.type === "fallback" && !outcome.blocked && (
        <>
          <strong className="font-semibold">Ultimo passaggio in WhatsApp:</strong> abbiamo scaricato {files} e aperto la chat con il messaggio. Allega {files} dalla cartella Download con la graffetta 📎, poi premi invia.
        </>
      )}
      {outcome.type === "fallback" && outcome.blocked && (
        <>
          <strong className="font-semibold">File scaricati.</strong> Il browser ha bloccato l&apos;apertura di WhatsApp:{" "}
          <a href={outcome.chatUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
            apri la chat con il messaggio
          </a>
          , poi allega {files} dalla cartella Download con la graffetta 📎 e premi invia.
        </>
      )}
      {outcome.type === "downloaded" && <>File scaricati: li trovi nella cartella Download.</>}
    </div>
  );
}
