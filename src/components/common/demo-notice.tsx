import { TriangleAlert } from "lucide-react";
import type { DataMode } from "@/lib/domain/types";

/**
 * Demo mode keeps sample data in a temporary file (reset on every new server instance):
 * it must never be used for real client data.
 */
export function DemoNotice({ mode }: { mode: DataMode }) {
  if (mode !== "demo") return null;
  return (
    <div role="note" className="mb-4 flex items-start gap-3 rounded-2xl border border-[#f1d9a8] bg-warning-soft px-4 py-3 text-[13.5px] leading-snug text-[#5c3b00]">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <strong className="font-semibold">Modalità demo.</strong> I dati sono di prova, temporanei e possono essere azzerati: non inserire dati reali
        dei clienti. Per salvarli in modo sicuro collega il database e attiva l&apos;accesso (vedi Impostazioni → Dati).
      </p>
    </div>
  );
}
