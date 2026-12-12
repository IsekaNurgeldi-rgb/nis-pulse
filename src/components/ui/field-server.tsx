import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Server-safe input for plain GET forms (no hooks). Same look as ui/field Input. */
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-12 w-full rounded-field border border-border bg-surface px-4 text-[15px] text-text placeholder:text-muted/70 outline-none transition-[border-color,box-shadow] duration-150 hover:border-border-strong focus:border-accent focus:ring-4 focus:ring-ring/40",
        className,
      )}
      {...props}
    />
  );
}
