const path = require("node:path");
const withPWA = require("next-pwa")({
  dest: "public",
  register: false,
  skipWaiting: true,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  reloadOnOnline: false,
  buildExcludes: [/app-build-manifest\.json$/],
  fallbacks: { document: "/offline.html" },
  runtimeCaching: [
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
  async redirects() {
    return [{ source: "/", destination: "/signin", permanent: false }];
  },
});
