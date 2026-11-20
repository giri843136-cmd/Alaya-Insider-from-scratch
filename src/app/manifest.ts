import type { MetadataRoute } from 'next';

/**
 * The web app manifest.
 *
 * Audit 2026-11-21: /site.webmanifest and /manifest.webmanifest both answered
 * 404 — the site advertised nothing and had no installable identity, while the
 * rest of the shell already behaves like an app (full-bleed canvas, sticky
 * chrome, offline-tolerant legal pages). This route makes it real: Next serves
 * it at /manifest.webmanifest and links it from every page automatically.
 *
 * Icons: the site ships one favicon (`src/app/favicon.ico`, 16x16). A manifest
 * may declare it with `sizes: 'any'`; a PNG set can be added later without
 * touching this file — declare the entries then, never invent files that do
 * not exist (a manifest pointing at missing icons is its own 404 class).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Alaya Insider — Better Products. Better Choices.',
    short_name: 'Alaya Insider',
    description:
      'Curated products, honest comparisons and practical recommendations — every pick checked before it earns a page.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0f3d2e',
    lang: 'en-IN',
    dir: 'ltr',
    categories: ['shopping', 'lifestyle'],
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
        purpose: 'any',
      },
    ],
  };
}
