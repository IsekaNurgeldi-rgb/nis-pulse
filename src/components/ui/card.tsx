import Link from "next/link";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-card border border-border bg-surface p-5 shadow-card sm:p-6", className)} {...props} />;
}

/**
 * A card that opens as a whole: put this class on the Card and use StretchedLink for its
 * main link. The link's overlay covers the card; other links and buttons inside stay on top.
 */
export const linkCardClass =
  "relative transition-[border-color,box-shadow,background-color] duration-150 hover:border-accent/60 hover:shadow-lg has-[[data-stretch]:focus-visible]:ring-2 has-[[data-stretch]:focus-visible]:ring-accent [&_:is(a,button,input,select,textarea,summary):not([data-stretch])]:relative [&_:is(a,button,input,select,textarea,summary):not([data-stretch])]:z-10";

export function StretchedLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} data-stretch className={cn("shrink-0 text-sm font-semibold text-accent-ink outline-none after:absolute after:inset-0 after:z-[1] after:rounded-card after:content-[''] hover:underline", className)}>
      {children}
    </Link>
  );
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-base font-bold text-text">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Badge({ className, tone = "neutral", ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "accent" | "warning" }) {
  const tones = {
    neutral: "bg-surface-2 text-muted border border-border",
    accent: "bg-accent-soft text-accent-ink",
    warning: "bg-warning-soft text-warning",
  };
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}
      {...props}
    />
  );
}

/** Honest empty / not-yet-available state. Never a fake button. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-4 py-8 text-center", className)}>
      {icon && (
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">{icon}</div>
      )}
      <p className="text-[15px] font-semibold text-text">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "danger", children, className }: { tone?: "danger" | "warning" | "accent"; children: ReactNode; className?: string }) {
  const tones = {
    danger: "bg-danger-soft text-danger",
    warning: "bg-warning-soft text-warning",
    accent: "bg-accent-soft text-accent-ink",
  };
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-field px-4 py-3 text-sm font-medium", tones[tone], className)}>
      {children}
    </div>
  );
}
