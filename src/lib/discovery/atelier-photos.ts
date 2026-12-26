import measurements from './atelier-vectors.json';

// Subject-shape-63 descriptors of approved photos, 2026-12-26.
// Tuples hold product slug, verified source URL and a normalized vector.
export const atelierPhotos=measurements as [string,string,number[]][];
