import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Video rooms (Jitsi Meet) are embedded at /live/room/[id]. Only this one origin (plus 8x8's script host for JaaS) is allowed.
const rawJitsi = (process.env.JITSI_DOMAIN ?? "meet.jit.si").trim().toLowerCase();
const jitsiHost = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(rawJitsi) ? rawJitsi : "meet.jit.si";
const jitsiOrigin = `https://${jitsiHost}`;

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${jitsiOrigin}`,
  `frame-src ${jitsiOrigin}`,
  `media-src 'self' blob: ${jitsiOrigin}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${jitsiOrigin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${jitsiOrigin} wss://${jitsiHost}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: `camera=(self "${jitsiOrigin}"), microphone=(self "${jitsiOrigin}"), display-capture=(self "${jitsiOrigin}"), geolocation=(), payment=()` },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ...(isProd ? [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The embedded PostgreSQL engine (PGlite) and the node-postgres driver must be
  // loaded by Node at runtime rather than bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Signed-in portal pages hold member data: never store them in a browser or proxy cache.
      { source: "/live/:path*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
      { source: "/live", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
      // Guest interview links are credentials in the address: never cache the page, never leak the link as a referrer.
      { source: "/interview/:path*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }, { key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
