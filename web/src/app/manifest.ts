import type { MetadataRoute } from "next";

/** Lets phones install the app to the home screen, opening full screen without browser bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Our Budget",
    short_name: "Budget",
    description: "Our family budget",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#eef1f6",
    theme_color: "#eef1f6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add entry", url: "/add", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Activity", url: "/activity", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
