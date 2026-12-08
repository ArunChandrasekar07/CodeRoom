import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// /room/ is intentionally crawlable so invite links get a preview card; those pages are noindex via meta robots.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/replay/", "/r/", "/dashboard", "/login", "/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
