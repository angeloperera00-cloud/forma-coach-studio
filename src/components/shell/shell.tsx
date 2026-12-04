"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, LogOut, Settings, UserRound } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { signOutAction } from "@/lib/actions/auth";
import type { Activity, DataMode } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, isActive, isEditorRoute, type NavItem } from "./nav";
import { BrandMark, Wordmark } from "./brand";
import { GlobalSearch } from "./global-search";
import { Avatar } from "@/components/ui/misc";
import { Tooltip } from "@/components/ui/overlays";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menus";

interface ShellValue {
  coach: { fullName: string; avatarUrl: string | null; studioName: string | null; email: string | null };
  mode: DataMode;
  loginEnabled: boolean;
  unreadCount: number;
  notifications: Activity[];
  openSearch: () => void;
}

const ShellContext = React.createContext<ShellValue | null>(null);

export function useShell() {
  const ctx = React.useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <AppShell>");
  return ctx;
}

export function AppShell({ children, ...value }: Omit<ShellValue, "openSearch"> & { children: React.ReactNode }) {
  const { t } = useI18n();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const openSearch = React.useCallback(() => setSearchOpen(true), []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ctx = React.useMemo(() => ({ ...value, openSearch }), [value, openSearch]);

  return (
    <ShellContext.Provider value={ctx}>
      <a
        href="#main"
        className="sr-only z-[60] rounded-lg bg-forest px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("Vai al contenuto")}
      </a>
      <div className="flex min-h-dvh">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
      <MobileTabBar />
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </ShellContext.Provider>
  );
}

/* --------------------------------- Sidebar -------------------------------- */
// Compact rail (icon + label) on tablets, wider with the wordmark on large screens.
function AppSidebar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const { coach, unreadCount, mode } = useShell();

  return (
    <aside
      aria-label={t("Navigazione principale")}
      className="sticky top-0 z-40 hidden h-dvh w-[92px] shrink-0 flex-col border-r bg-card md:flex xl:w-[220px]"
    >
      <Link
        href="/"
        className="mx-3 mt-4 mb-5 flex items-center justify-center gap-2.5 rounded-xl py-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 xl:justify-start xl:px-2.5"
        aria-label={t("tonia. — Home")}
      >
        <BrandMark size={36} />
        <span className="hidden leading-tight xl:block">
          <Wordmark className="block text-[20px] leading-none" />
          <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground">Personal Trainer Studio</span>
        </span>
      </Link>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2.5 xl:px-3">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <SidebarLink item={item} active={isActive(pathname, item)} badge={item.badge === "unread" ? unreadCount : 0} />
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex flex-col items-center gap-1 border-t p-2.5 xl:items-stretch xl:p-3">
        <CoachMenu coach={coach} mode={mode} />
      </div>
    </aside>
  );
}

function SidebarLink({ item, active, badge }: { item: NavItem; active: boolean; badge: number }) {
  const { t } = useI18n();
  const Icon = item.icon;
  const label = t(item.label);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11.5px] font-medium outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/30",
        "xl:h-11 xl:flex-row xl:gap-3 xl:px-3 xl:py-0 xl:text-[14.5px]",
        active ? "bg-pale text-forest" : "text-foreground/75 hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className={cn("size-[21px] shrink-0 xl:size-[19px]", active ? "text-forest" : "text-muted-foreground")} strokeWidth={active ? 2.2 : 1.9} />
      <span className="max-w-full truncate">{label}</span>
      {badge > 0 && (
        <span
          className="absolute top-1.5 right-3 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10.5px] font-semibold text-white tabular xl:static xl:ml-auto"
          aria-label={t("{n} notifiche da leggere").replace("{n}", String(badge))}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}

function CoachMenu({ coach, mode }: { coach: ShellValue["coach"]; mode: DataMode }) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <Tooltip content={coach.fullName} side="right">
        <DropdownMenuTrigger
          className="flex items-center gap-3 rounded-2xl p-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/30 data-[state=open]:bg-muted xl:p-2"
          aria-label={t("Menu account")}
        >
          <Avatar src={coach.avatarUrl} name={coach.fullName} size={36} />
          <div className="hidden min-w-0 flex-1 leading-tight xl:block">
            <div className="truncate text-[13.5px] font-semibold">{coach.fullName}</div>
            <div className="truncate text-[12px] text-muted-foreground">{mode === "demo" ? t("Modalità demo") : t("Personal trainer")}</div>
          </div>
        </DropdownMenuTrigger>
      </Tooltip>
      <AccountMenuContent coach={coach} mode={mode} side="right" />
    </DropdownMenu>
  );
}

export function AccountMenuContent({ coach, mode, side = "bottom" }: { coach: ShellValue["coach"]; mode: DataMode; side?: "right" | "bottom" }) {
  const { t } = useI18n();
  const { loginEnabled } = useShell();
  const [, startTransition] = React.useTransition();
  return (
    <DropdownMenuContent side={side} align="end" className="w-64">
      <DropdownMenuLabel className="normal-case tracking-normal">
        <div className="flex items-center gap-3 py-1">
          <Avatar src={coach.avatarUrl} name={coach.fullName} size={36} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13.5px] font-semibold text-foreground">{coach.fullName}</div>
            <div className="truncate text-[12px] font-normal text-muted-foreground">{coach.email ?? coach.studioName ?? ""}</div>
          </div>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild>
        <Link href="/settings#profilo">
          <UserRound /> {t("Il mio profilo")}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/settings">
          <Settings /> {t("Impostazioni")}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/settings#dati">
          <Database /> {mode === "demo" ? t("Modalità demo · dati di prova") : t("Dati salvati nel database")}
        </Link>
      </DropdownMenuItem>
      {loginEnabled && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => startTransition(() => signOutAction())}>
            <LogOut /> {t("Esci")}
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );
}

/* ----------------------------- Mobile tab bar ----------------------------- */
function MobileTabBar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const { unreadCount } = useShell();
  if (isEditorRoute(pathname)) return null;

  return (
    <nav
      data-mobile-nav
      aria-label={t("Navigazione")}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className="mx-auto grid h-[62px] max-w-lg grid-cols-5 px-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item);
          const Icon = item.icon;
          const badge = item.badge === "unread" ? unreadCount : 0;
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full flex-col items-center justify-center gap-1 text-[10.5px] font-medium",
                  active ? "text-forest" : "text-muted-foreground",
                )}
              >
                <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-pale")}>
                  <Icon className="size-[20px]" strokeWidth={active ? 2.2 : 1.9} />
                </span>
                {item.short ? (
                  <>
                    <span className="max-w-full truncate px-0.5 min-[380px]:hidden">{t(item.short)}</span>
                    <span className="max-w-full truncate px-0.5 tracking-[-0.01em] max-[379px]:hidden">{t(item.label)}</span>
                  </>
                ) : (
                  <span className="max-w-full truncate px-0.5">{t(item.label)}</span>
                )}
                {badge > 0 && <span className="absolute top-2 right-[calc(50%-20px)] size-2 rounded-full bg-primary ring-2 ring-card" aria-hidden />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
