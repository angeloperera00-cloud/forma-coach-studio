"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useShell } from "./shell";
import { Brand } from "./brand";
import { Kbd } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";

export interface Crumb {
  label: string;
  href?: string;
}

interface TopbarProps {
  title: string;
  breadcrumbs?: Crumb[];
  /** Contextual primary action(s), right side */
  actions?: React.ReactNode;
  /** Back link, shown on every screen size */
  backHref?: string;
  /** Accessible name of the back link (e.g. "Torna ai clienti") */
  backLabel?: string;
  /** Hide the title on mobile (dashboard greeting replaces it) */
  mobileTitleHidden?: boolean;
  /** Extra mobile-only action (e.g. the green "Esporta" button on editors) */
  mobileActions?: React.ReactNode;
  /** Icon-only search (editors need the room for their actions) */
  compactSearch?: boolean;
  /** Show the tonia. wordmark instead of the title on phones (Home) */
  brand?: boolean;
}

const noopSubscribe = () => () => {};

export function Topbar({ title, breadcrumbs = [], actions, backHref, backLabel, mobileTitleHidden, mobileActions, compactSearch, brand }: TopbarProps) {
  const { t } = useI18n();
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-topbar
      className={cn(
        "sticky top-0 z-30 border-b bg-background/80 backdrop-blur-xl transition-[border-color,box-shadow] duration-200 supports-[backdrop-filter]:bg-background/72",
        scrolled ? "border-border shadow-[0_1px_0_rgb(20_20_30/0.02)]" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-[60px] w-full max-w-[1480px] items-center gap-2 px-4 md:h-16 md:gap-3 md:px-6 xl:px-8">
        {backHref && (
          <Button asChild variant="outline" size="icon" className="-ml-1 shrink-0 rounded-full">
            <Link href={backHref} aria-label={backLabel ?? t("Indietro")} title={backLabel ?? t("Indietro")}>
              <ChevronLeft className="size-5" />
            </Link>
          </Button>
        )}
        <div className="min-w-0 flex-1">
          {breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
          {brand && (
            <Link href="/" className="md:hidden" aria-label="tonia. — Home">
              <Brand />
            </Link>
          )}
          {/* The page heading; on Home the greeting is the heading instead. */}
          {React.createElement(brand ? "div" : "h1", { className: cn("truncate text-[16px] font-semibold tracking-tight min-[400px]:text-[17px] md:text-[19px]", (mobileTitleHidden || brand) && "max-md:hidden") }, title)}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          <SearchTrigger compact={compactSearch} />
          {mobileActions && <div className="md:hidden">{mobileActions}</div>}
          {actions && <div className={cn("flex items-center gap-2", mobileActions && "max-md:hidden")}>{actions}</div>}
        </div>
      </div>
    </header>
  );
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("Percorso")} className="mb-0.5 hidden md:block">
      <ol className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
        <li>
          <Link href="/" className="rounded transition-colors hover:text-foreground">
            {t("Home")}
          </Link>
        </li>
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1">
            <ChevronRight className="size-3.5 shrink-0 opacity-60" aria-hidden />
            {c.href && i < items.length - 1 ? (
              <Link href={c.href} className="truncate rounded transition-colors hover:text-foreground">
                {c.label}
              </Link>
            ) : (
              <span className="truncate" aria-current={i === items.length - 1 ? "page" : undefined}>
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function SearchTrigger({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const { openSearch } = useShell();
  const mac = React.useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => true,
  );
  return (
    <>
      <button
        onClick={openSearch}
        className={cn(
          "hidden h-10 w-56 items-center gap-2.5 rounded-xl border border-input bg-card px-3 text-[13.5px] text-muted-foreground shadow-[0_1px_1px_rgb(20_20_30/0.03)] transition-colors hover:border-border-strong hover:text-foreground xl:w-64",
          !compact && "lg:flex",
        )}
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">{t("Cerca…")}</span>
        <span className="flex items-center gap-0.5">
          <Kbd>{mac ? "⌘" : t("Ctrl")}</Kbd>
          <Kbd>{t("K")}</Kbd>
        </span>
      </button>
      <Button variant="ghost" size="icon" onClick={openSearch} className={cn(!compact && "lg:hidden")} aria-label={t("Cerca")}>
        <Search className="size-[19px]" />
      </Button>
    </>
  );
}

/** Standard page content container below the topbar. */
export function PageContainer({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <main id="main" className={cn("mx-auto w-full max-w-[1480px] flex-1 px-4 pt-3 pb-28 md:px-6 md:pt-5 md:pb-12 xl:px-8", className)}>
      {children}
    </main>
  );
}
