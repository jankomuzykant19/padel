import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    lang: "pl",
    name: "Punto — Americano i Mexicano",
    short_name: "Punto",
    description: "Sesje padla, wyniki i ranking bez zbędnych kont.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f1e8",
    theme_color: "#f3f1e8",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
