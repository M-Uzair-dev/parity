import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE, priority: 1 },
    { url: `${SITE}/sign-up`, priority: 0.5 },
    { url: `${SITE}/sign-in`, priority: 0.3 },
  ];
}
