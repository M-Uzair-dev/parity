import type { MetadataRoute } from "next";
import { DESCRIPTION } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Parity",
    short_name: "Parity",
    description: DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#f1f5f8",
    theme_color: "#f1f5f8",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
