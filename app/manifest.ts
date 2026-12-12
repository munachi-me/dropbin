import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DropBin",
    short_name: "DropBin",
    description: "Guest-first file sharing with a public download link and a private management link.",
    start_url: "/drop",
    display: "standalone",
    background_color: "#f7f4ed",
    theme_color: "#c93a1a",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  };
}
