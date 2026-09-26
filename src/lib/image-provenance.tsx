/**
 * UNIT J item 2 (owner, 2026-09-26): STANDING IMAGE PROVENANCE. Every product
 * image must carry a recorded source, and the source must be one of the three
 * lawful values below. An image with NO recorded source is UNVERIFIED —
 * flagged in the admin (impossible to miss on the product editor), never
 * blocked: blocking would stop the owner working. A claim that is not one of
 * the three values normalizes to '' — junk never becomes provenance.
 *
 * Why: an image that came from a listing is Program Content and the policy
 * forbids storing it (RUNBOOK:471 — the site displays its own editorial
 * product images). Recording WHERE every image came from turns provenance
 * into a standing contract instead of an audit-day archaeology dig.
 */

export const IMAGE_SOURCES = ['owner-photographed', 'owner-generated', 'supplier-permissioned'] as const;

export type ImageSource = (typeof IMAGE_SOURCES)[number];

export function isRecordedImageSource(v: unknown): v is ImageSource {
  return typeof v === 'string' && (IMAGE_SOURCES as readonly string[]).includes(v);
}

/**
 * The ONE validator every write path funnels through (product create/PUT,
 * upload, CSV import). Case-insensitive, whitespace-tolerant; anything that
 * is not exactly one of the three lawful values — junk, "pulled off the
 * listing", empty, null, absent — normalizes to '' (UNVERIFIED).
 */
export function normalizeImageSource(v: unknown): string {
  if (!isRecordedImageSource(typeof v === 'string' ? v.trim().toLowerCase() : v)) return '';
  return (v as string).trim().toLowerCase();
}

/** Human labels for the admin UI. */
export const IMAGE_SOURCE_LABELS: Record<ImageSource, string> = {
  'owner-photographed': 'Owner-photographed',
  'owner-generated': 'Owner-generated',
  'supplier-permissioned': 'Supplier-permissioned',
};

/**
 * The editor banner (client component). UNVERIFIED is rendered in red with
 * the remedies named inline — the owner should never have to discover the
 * rule from a doc. No image on the product: nothing to verify, no banner.
 */
export function ProvenanceBanner({ imageSource, hasImage }: { imageSource: string; hasImage: boolean }) {
  if (hasImage && !imageSource) {
    return (
      <div className="border border-red-200 bg-red-50 rounded-lg p-3 mb-3">
        <p className="text-sm font-semibold text-red-700">⚠ Image provenance UNVERIFIED</p>
        <p className="text-xs text-red-700 mt-1">
          No recorded source for this image. Record one of: <strong>owner-photographed</strong>,{' '}
          <strong>owner-generated</strong>, <strong>supplier-permissioned</strong> — in the Media tab below.
          An image taken from a listing is Program Content and must not be stored.
        </p>
      </div>
    );
  }
  if (hasImage && imageSource) {
    const label =
      IMAGE_SOURCE_LABELS[imageSource as ImageSource] ||
      imageSource;
    return (
      <div className="border border-green-200 bg-green-50 rounded-lg p-3 mb-3">
        <p className="text-xs text-green-800">
          Image source: <strong>{label}</strong> — verified provenance.
        </p>
      </div>
    );
  }
  return null;
}
