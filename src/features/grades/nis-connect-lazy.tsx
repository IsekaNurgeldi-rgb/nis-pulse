"use client";
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { NisConnect } from "./nis-connect";

/** NIS Connect is loaded only when the student opens Mode B. */
const Lazy = dynamic(() => import("./nis-connect").then((m) => m.NisConnect), {
  ssr: false,
  loading: () => <div className="h-40 animate-pulse rounded-card bg-surface-2" aria-hidden />,
});

export function NisConnectLazy(props: ComponentProps<typeof NisConnect>) {
  return <Lazy {...props} />;
}
