import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ViGrow",
    short_name: "ViGrow",
    description: "A private workout log for one local gym.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#0b1411",
    theme_color: "#0b1411",
    icons: [
      { src: "/icons/vigrow-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/vigrow-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/vigrow-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
