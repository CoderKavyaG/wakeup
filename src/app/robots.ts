import type { MetadataRoute } from "next";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV === "preview") {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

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
