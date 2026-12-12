export default function Loading() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <div className="h-9 w-56 animate-pulse rounded-xl bg-border/70" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-border/60" />
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="h-40 animate-pulse rounded-card bg-surface" />
        <div className="h-40 animate-pulse rounded-card bg-surface" />
      </div>
    </div>
  );
}
