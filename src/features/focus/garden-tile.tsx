"use client";
import dynamic from "next/dynamic";
import type { Species } from "./tree-model";

const GardenScene = dynamic(() => import("./garden-scene").then((m) => m.GardenScene), { ssr: false, loading: () => <div className="h-40 animate-pulse bg-surface-2" /> });

export function GardenTile({ species }: { species: Species }) {
  return (
    <div className="h-40 bg-[#F5F8F2] dark:bg-surface-2">
      <GardenScene species={species} growth={1} compact />
    </div>
  );
}
