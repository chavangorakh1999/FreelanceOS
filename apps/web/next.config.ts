import type { NextConfig } from 'next';

/**
 * Browser-side defences (PRD §10.1). The app never needs to be framed, to open the camera, or to post forms
 * to another origin (except Cashfree's checkout, which clients are handed to when they pay an invoice), so all of that is
 * switched off. The microphone and tab capture are allowed for this origin only, for recording meetings (the browser still
 * asks the user). A script-src CSP would need per-request nonces for Next's inline
 * runtime; that is listed as a follow-up in docs/security.md rather than shipped half-done.
 */
const securityHeaders = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://*.cashfree.com; object-src 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
];

const config: NextConfig = {
  transpilePackages: ['@freelanceos/shared'],
  // Read the shared package from its source, not its compiled dist/: a dist/ built before a change (it is not in git)
  // made new exports undefined at runtime, and hosts like Vercel never build it at all.
  turbopack: { resolveAlias: { '@freelanceos/shared': '../../packages/shared/src/index.ts' } },
  poweredByHeader: false,
  async headers() { return [{ source: '/:path*', headers: securityHeaders }]; },
  /**
   * One origin for the browser: with API_ORIGIN set (and NEXT_PUBLIC_API_URL=/api), /api/* is forwarded to the API, so its
   * SameSite=Strict refresh cookies are first-party even when the API lives on another domain (e.g. Vercel + App Runner).
   * Not needed when web and API share a parent domain (app.example.com and api.example.com).
   */
  async rewrites() {
    const api = process.env.API_ORIGIN?.replace(/\/$/, '');
    return api ? [{ source: '/api/:path*', destination: `${api}/:path*` }] : [];
  },
};

export default config;
