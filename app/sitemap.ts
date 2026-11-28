import type { MetadataRoute } from "next";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/pricing", "/sur-mesure", "/signup", "/login", "/contact", "/mentions-legales", "/cgv", "/confidentialite", "/cookies"];
  return pages.map((path): MetadataRoute.Sitemap[number] => ({
    url: `${BASE_URL}${path}`,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : path === "/pricing" ? 0.8 : 0.4,
  }));
}
