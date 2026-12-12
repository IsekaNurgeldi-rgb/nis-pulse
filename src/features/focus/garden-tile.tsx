"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Species } from "./tree-model";

const GardenScene = dynamic(() => import("./garden-scene").then((m) => m.GardenScene), { ssr: false, loading: () => <div className="h-40 animate-pulse bg-surface-2" /> });

/**
 * One tree of the garden. Its 3D scene (a WebGL context each) mounts only once the
 * tile scrolls near the screen, so a big garden doesn't open dozens of contexts at once.
 */
export function GardenTile({ species }: { species: Species }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        setVisible(true);
        io.disconnect();
      }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="h-40 bg-[#F5F8F2] dark:bg-surface-2">
      {visible ? <GardenScene species={species} growth={1} compact /> : <div className="h-40 animate-pulse bg-surface-2" />}
    </div>
  );
}
