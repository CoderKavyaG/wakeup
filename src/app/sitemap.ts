import type { MetadataRoute } from "next";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = resolveCanonicalOrigin();

  return [
    { url: `${baseUrl}/`, changeFrequency: "weekly", priority: 1.0 },
    { url: `${baseUrl}/docs`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${baseUrl}/privacy`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${baseUrl}/terms`, changeFrequency: "yearly", priority: 0.4 },
  ];
}
