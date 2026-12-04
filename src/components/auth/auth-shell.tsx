import Link from "next/link";
import type { Locale } from "@/lib/i18n/core";
import { Brand } from "@/components/shell/brand";

/** Centered card layout shared by the auth pages (pending, reset password, legal). */
// `locale` is still passed by the pages (Italian only); kept in the props for compatibility.
export function AuthShell({ children, wide }: { locale: Locale; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-background">
      <header className="relative flex items-center justify-between px-5 py-5 sm:px-10">
        <Link href="/login" className="flex items-center" aria-label="tonia. – Personal Trainer Studio">
          <Brand />
        </Link>
      </header>
      <main className="relative flex flex-1 justify-center px-5 pt-6 pb-12 sm:items-center sm:pt-0">
        <section className={`w-full ${wide ? "max-w-[720px]" : "max-w-[460px]"} rounded-[28px] border bg-card px-5 py-8 shadow-card sm:px-9 sm:py-10`}>
          {children}
        </section>
      </main>
    </div>
  );
}
