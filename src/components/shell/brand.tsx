import { cn } from "@/lib/utils";

/** Tonia mark: a lowercase "t." on dark forest green, with a light-green dot. */
export function BrandMark({ className, size = 34 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#123E30" />
      <path d="M13 8.5v11.2c0 2.3 1.3 3.6 3.6 3.6h1.4" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M9.6 13.2h8.4" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="22.6" cy="21.8" r="2.1" fill="#8FD19E" />
    </svg>
  );
}

/** "tonia." wordmark — the final dot in brand green. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-bold tracking-[-0.03em] text-foreground", className)}>
      tonia<span className="text-brand">.</span>
    </span>
  );
}

export function Brand({ compactClassName, subtitle = true }: { compactClassName?: string; subtitle?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <div className={cn("min-w-0 leading-tight", compactClassName)}>
        <Wordmark className="block text-[19px] leading-none" />
        {subtitle && <div className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">Personal Trainer Studio</div>}
      </div>
    </div>
  );
}
