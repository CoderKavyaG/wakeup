import type { MetadataRoute } from "next";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveCanonicalOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/privacy", "/terms", "/docs"],
        disallow: ["/dashboard", "/pair", "/api/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
