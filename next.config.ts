import type { NextConfig } from "next";

// Content Security Policy: scripts only from Kyra itself (no third-party scripts at all).
// Map pictures may come from any HTTPS tile server configured in KYRA_MAP_TILES.
const dev = process.env.NODE_ENV !== "production";
const tileOrigin = (() => {
  try {
    return process.env.KYRA_MAP_TILES ? new URL(process.env.KYRA_MAP_TILES.replace(/[{}]/g, "")).origin : "";
  } catch {
    return "";
  }
})();
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https: ${tileOrigin}`.trim(),
  `connect-src 'self' https: ${tileOrigin}${dev ? " ws:" : ""}`.trim(),
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Embedded Postgres (PGlite) ships WASM + data files; keep it out of the bundler.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs"],
  poweredByHeader: false,
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
          { key: "Content-Security-Policy", value: csp },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(process.env.KYRA_SECURE_COOKIES === "true" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
        ],
      },
      {
        // A poster file may be shown in a frame on Kyra's own print page (PDF preview and printing).
        // Later rules win, so this replaces the two framing headers above for this path only.
        source: "/farms/:farmId/posters/:posterId/file",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
