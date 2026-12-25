import type { MetadataRoute } from "next";
import { BRAND_DOMAIN, BRAND_HOST } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/login",
          "/register",
          "/profile",
          "/welcome",
          "/forgot-password",
          "/reset-password",
          "/verify-email",
        ],
      },
    ],
    sitemap: `${BRAND_DOMAIN}/sitemap.xml`,
    host: BRAND_HOST,
  };
}
