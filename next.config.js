const path = require("node:path");
const withPWA = require("next-pwa")({
  dest: "public",
  register: false,
  skipWaiting: true,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  reloadOnOnline: false,
  buildExcludes: [/app-build-manifest\.json$/],
  publicExcludes: ["!noprecache/**/*", "!gym-bg.jpg"],
  fallbacks: { document: "/offline.html" },
  runtimeCaching: [
    {
      urlPattern: ({ url, request }) => url.origin === self.location.origin &&
        url.pathname === "/workouts" && !url.search && !request.headers.has("RSC") &&
        (request.mode === "navigate" || request.headers.get("X-Repmark-Warm-Shell") === "1"),
      handler: "NetworkFirst",
      options: {
        cacheName: "repmark-workout-shell-v1",
        cacheableResponse: { statuses: [200], headers: { "X-Repmark-Workout-Shell": "1" } },
        expiration: { maxEntries: 1, maxAgeSeconds: 604800 },
      },
    },
    {
      urlPattern: ({ url, request }) => url.origin === self.location.origin &&
        url.pathname === "/activity" && !url.search && !request.headers.has("RSC") &&
        (request.mode === "navigate" || request.headers.get("X-Repmark-Warm-Shell") === "1"),
      handler: "NetworkFirst",
      options: {
        cacheName: "repmark-activity-shell-v1",
        cacheableResponse: { statuses: [200], headers: { "X-Repmark-Activity-Shell": "1" } },
        expiration: { maxEntries: 1, maxAgeSeconds: 604800 },
      },
    },
    {
      urlPattern: ({ url, request }) => url.origin === self.location.origin &&
        (url.pathname.startsWith("/api/") || request.mode === "navigate"),
      handler: "NetworkOnly",
      options: {},
    },
  ],
  disable: process.env.NODE_ENV === "development",
});

module.exports = withPWA({
  distDir: process.env.REPMARK_BUILD_DIR || ".next",
  outputFileTracingRoot: path.join(__dirname),
  async headers() {
    return [{ source: "/workouts", headers: [{ key: "X-Repmark-Workout-Shell", value: "1" }] },{ source: "/activity", headers: [{ key: "X-Repmark-Activity-Shell", value: "1" }] }];
  },
  async redirects() {
    return [{ source: "/", destination: "/signin", permanent: false }];
  },
});
