import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kyra — farm planning",
    short_name: "Kyra",
    description: "Farm plan, crop guides and field records.",
    start_url: "/farms",
    display: "standalone",
    background_color: "#f7f5ef",
    theme_color: "#1f4d3a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
