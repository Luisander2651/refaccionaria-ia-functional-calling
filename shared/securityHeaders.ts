/**
 * Security headers for every response (S-05; decision 015 for fonts; HSTS from decision 021).
 * Defined once: the Worker middleware applies them to /api/* and the build writes them to
 * `_headers` for static assets.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const securityHeaders = {
  'Content-Security-Policy': contentSecurityPolicy,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // One year, no includeSubDomains or preload: production lives on workers.dev (decision 021).
  'Strict-Transport-Security': 'max-age=31536000',
} as const;

/** Cloudflare `_headers` file content that applies the same headers to every static path. */
export function headersFile(): string {
  const lines = Object.entries(securityHeaders).map(([name, value]) => `  ${name}: ${value}`);
  return ['/*', ...lines, ''].join('\n');
}
