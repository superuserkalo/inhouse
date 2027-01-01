import type { MetadataRoute } from "next";
import { allDocs } from "@/lib/docs";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/docs", ...allDocs().map(({ slug }) => `/docs/${slug}`)];
  return pages.map((page) => ({ url: `${SITE_URL}${page}` }));
}
