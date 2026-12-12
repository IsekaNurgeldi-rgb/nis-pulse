import { cn } from "@/lib/utils";

/** NIS Pulse mark: a pulse line. Not an NIS logo; the project is independent. */
export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="16" fill="var(--accent)" />
        <path
          d="M14 34h8l5-11 9 22 6-14 3 3h5"
          fill="none"
          stroke="var(--on-accent)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {withText && <span className="text-[17px] font-extrabold tracking-tight text-text">NIS Pulse</span>}
    </span>
  );
}
