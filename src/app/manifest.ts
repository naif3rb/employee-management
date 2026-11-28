import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/work",
    name: "ميدان لإدارة العمليات",
    short_name: "ميدان",
    start_url: "/work",
    display: "standalone",
    lang: "ar",
    dir: "rtl",
    theme_color: "#151a31",
    background_color: "#f4f6fb",
    icons: [
      { src: "/icons/field-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/field-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
