import { msg } from "@/lib/i18n/core";
import { Apple, Bell, BookOpen, CalendarDays, ChartLine, Dumbbell, House, LayoutGrid, Salad, Settings, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** Used in the phone bottom bar only below 380 px, where the full label does not fit. */
  short?: string;
  icon: LucideIcon;
  badge?: "unread";
  /** Other paths that belong to this section (e.g. the libraries under "Altro"). */
  also?: string[];
  description?: string;
}

/** Tools reachable from "Altro". */
export const MORE_ITEMS: NavItem[] = [
  { href: "/exercises", label: msg("Libreria esercizi"), icon: BookOpen, description: msg("Esercizi con foto, gruppi muscolari e attrezzatura") },
  { href: "/foods", label: msg("Libreria alimenti"), icon: Apple, description: msg("Alimenti, ricette e pasti personalizzati") },
  { href: "/progress", label: msg("Progressi clienti"), icon: ChartLine, description: msg("Peso e misure registrati") },
  { href: "/calendar", label: msg("Calendario"), icon: CalendarDays, description: msg("Appuntamenti e controlli") },
  { href: "/notifications", label: msg("Notifiche"), icon: Bell, badge: "unread", description: msg("Promemoria e attività recenti") },
  { href: "/settings", label: msg("Impostazioni"), icon: Settings, description: msg("Profilo, messaggi WhatsApp, PDF e dati") },
];

/** The five sections: sidebar on desktop, bottom bar on phones. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: msg("Home"), icon: House },
  { href: "/clients", label: msg("Clienti"), icon: Users },
  { href: "/workouts", label: msg("Schede"), icon: Dumbbell },
  { href: "/nutrition", label: msg("Alimentazione"), short: msg("Alimenti"), icon: Salad },
  { href: "/altro", label: msg("Altro"), icon: LayoutGrid, badge: "unread", also: MORE_ITEMS.map((i) => i.href) },
];

export const ALL_NAV_ITEMS = [...NAV_ITEMS, ...MORE_ITEMS];

export function isActive(pathname: string, item: NavItem | string) {
  const href = typeof item === "string" ? item : item.href;
  const match = (h: string) => (h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`));
  if (match(href)) return true;
  return typeof item !== "string" && (item.also ?? []).some(match);
}

/** Editors take the full mobile viewport: no bottom tab bar (they have their own back button and actions). */
export function isEditorRoute(pathname: string) {
  return /^\/(workouts|nutrition)\/(new|[0-9a-f-]{36})$/.test(pathname);
}
