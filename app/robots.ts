import type { MetadataRoute } from "next";
import { BRAND_DOMAIN } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/admin/", "/api/", "/login", "/register", "/profile"],
      },
    ],
    sitemap: `${BRAND_DOMAIN}/sitemap.xml`,
    host: BRAND_DOMAIN,
  };
}
