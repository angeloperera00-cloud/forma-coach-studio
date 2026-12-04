"use client";

import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import type { DataMode } from "@/lib/domain/types";
import { MORE_ITEMS } from "./nav";
import { useShell } from "./shell";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/actions/auth";
import { useI18n } from "@/lib/i18n/client";

export function MoreView({ unread, mode }: { unread: number; mode: DataMode }) {
  const { t } = useI18n();
  const { coach, loginEnabled } = useShell();
  return (
    <div className="flex flex-col gap-4">
      <Link href="/settings#profilo" className="flex items-center gap-3 rounded-3xl bg-muted p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
        <Avatar src={coach.avatarUrl} name={coach.fullName} size={48} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[16px] font-semibold">{coach.fullName}</span>
          <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{mode === "demo" ? "Modalità demo · dati di prova" : "Personal trainer"}</span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </Link>

      <ul className="grid gap-2.5 sm:grid-cols-2">
        {MORE_ITEMS.map((item) => {
          const Icon = item.icon;
          const badge = item.badge === "unread" ? unread : 0;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-[72px] items-center gap-3.5 rounded-2xl border bg-card px-4 py-3 outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/30"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-pale text-forest">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[15px] font-semibold">{t(item.label)}</span>
                  {item.description && <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{t(item.description)}</span>}
                </span>
                {badge > 0 && (
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-[12px] font-semibold text-white tabular" aria-label={`${badge} da leggere`}>
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>

      {loginEnabled && (
        <form action={signOutAction} className="pt-2">
          <Button type="submit" variant="destructive-ghost">
            <LogOut /> Esci
          </Button>
        </form>
      )}
    </div>
  );
}
