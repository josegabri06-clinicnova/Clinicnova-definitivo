import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todas las páginas y APIs.
 * - HSTS: el navegador solo usa HTTPS con clinic-nova.com.
 * - frame-ancestors / X-Frame-Options: nadie puede meter el panel en un iframe (clickjacking).
 * - nosniff, Referrer-Policy y Permissions-Policy: reducen fugas de datos y permisos del navegador.
 * La CSP aplicada es deliberadamente acotada (no restringe scripts) para no romper la web, el SDK
 * de Meta ni los vídeos; endurecerla con nonces es el siguiente paso.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests",
  },
];

const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Datos de pacientes y del panel: que ningún navegador ni proxy los guarde en caché
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
