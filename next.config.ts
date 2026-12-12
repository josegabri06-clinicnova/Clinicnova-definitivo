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

const cities = ['madrid', 'barcelona', 'valencia', 'sevilla', 'malaga', 'bilbao',
  'alicante', 'zaragoza', 'granada', 'murcia', 'valladolid'];
const legacy = [
  ['/software-gestion-clinica-dental-', '/clinicas-dentales'],
  ['/software-gestion-clinica-estetica-', '/clinicas-esteticas'],
  ['/software-gestion-clinica-medica-', '/clinicas-medicas'],
  ['/blog-automatizacion-clinicas-', '/blog'],
];

const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  async redirects() {
    return [
      ...legacy.flatMap(([prefix, destination]) => cities.map(city => ({
        source: prefix + city, destination, statusCode: 301 as const,
      }))),
      { source: '/privacidad', destination: '/politica-de-privacidad', statusCode: 301 },
      { source: '/cookies', destination: '/politica-de-cookies', statusCode: 301 },
      { source: '/condiciones-de-contratacion', destination: '/terminos-de-uso', statusCode: 301 },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      ...['admin', 'doctor', 'presupuesto', 'citas', 'cal', 'api', 'webhook'].map(section => ({
        source: '/' + section + '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      })),
      // Datos de pacientes y del panel: que ningún navegador ni proxy los guarde en caché
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
