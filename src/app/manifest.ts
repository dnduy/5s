import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HueIC 5S",
    short_name: "HueIC 5S",
    description: "Quản lý hoạt động 5S - Trường Cao đẳng Công nghiệp Huế",
    start_url: "/",
    display: "standalone",
    background_color: "#F3F5F1",
    theme_color: "#0B6B4F",
    lang: "vi",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
