import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NIS Pulse",
    short_name: "NIS Pulse",
    description: "Расписание, СОР/СОЧ, подготовка и Focus Garden для учеников НИШ",
    id: "/home",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f5f8f2",
    theme_color: "#8dc63f",
    lang: "ru",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Расписание", url: "/schedule", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Подготовка", url: "/prepare", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Focus Garden", url: "/focus", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
