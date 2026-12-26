import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rapi Studio",
    short_name: "Rapi Studio",
    description:
      "Hemat waktu dan Jutaan rupiah dengan desain interior PVC yang lebih mudah & cepat.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#826DF8",
    orientation: "portrait",
    icons: [
      {
        src: "/logo-one.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
  };
}
