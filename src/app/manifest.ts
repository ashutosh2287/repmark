import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Repmark",
    short_name: "Repmark",
    description: "Log workouts and track your training progress.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#121316",
    theme_color: "#121316",
    icons: [
      { src: "/repmark-192.png", sizes: "192x192", type: "image/png" },
      { src: "/repmark-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
