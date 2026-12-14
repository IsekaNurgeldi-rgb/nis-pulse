"use client";
import type { ComponentProps } from "react";

/** A GET filter form that applies as soon as a select changes; Enter in a text box still submits. */
export function AutoSubmitForm({ children, ...props }: ComponentProps<"form">) {
  return (
    <form
      {...props}
      onChange={(e) => {
        if ((e.target as HTMLElement).tagName === "SELECT") e.currentTarget.requestSubmit();
      }}
    >
      {children}
    </form>
  );
}
