import type { NextConfig } from "next";

const supabaseHost = (() => {
  try {
    return process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  // This folder is the project root (a stray lockfile in a parent folder must not change what is traced).
  outputFileTracingRoot: process.cwd(),
  // react-pdf renders on the server inside route handlers.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Fonts and bundled images are read from disk when generating PDFs.
  outputFileTracingIncludes: {
    "/api/pdf/**": ["./src/lib/pdf/fonts/**", "./public/exercises/**", "./public/foods/**", "./public/brand/**"],
    "/api/image/**": ["./src/lib/pdf/fonts/**", "./public/exercises/**", "./public/foods/**"],
    // The client area renders the same PDFs and images for its downloads.
    "/api/portale/**": ["./src/lib/pdf/fonts/**", "./public/exercises/**", "./public/foods/**", "./public/brand/**"],
  },
  // Security headers for every response. No full CSP on purpose: Next.js inline scripts and the
  // OAuth redirects (Google, Facebook, Apple) would need nonces; these cover clickjacking, MIME
  // sniffing, referrer leaks and unused browser features.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      ...(supabaseHost && !supabaseHost.endsWith(".supabase.co") ? [{ protocol: "https" as const, hostname: supabaseHost }] : []),
    ],
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
