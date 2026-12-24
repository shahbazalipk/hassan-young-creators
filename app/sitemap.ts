import type { MetadataRoute } from "next";
import { BRAND_DOMAIN } from "@/lib/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: `${BRAND_DOMAIN}/`, lastModified, changeFrequency: "daily", priority: 1 },
    { url: `${BRAND_DOMAIN}/fun-quiz`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BRAND_DOMAIN}/nico-ai`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BRAND_DOMAIN}/welcome`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BRAND_DOMAIN}/kidmind-ai`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BRAND_DOMAIN}/flash-cards`, lastModified, changeFrequency: "monthly", priority: 0.6 },
  ];
}
