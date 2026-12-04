import type { MetadataRoute } from "next";

/** Installable app (Add to Home Screen). No offline caching of private client data. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "tonia. — Personal Trainer Studio",
    short_name: "tonia.",
    description: "Schede di allenamento e schede alimentari da creare e condividere su WhatsApp.",
    lang: "it",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8faf8",
    theme_color: "#f8faf8",
    categories: ["health", "fitness", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
