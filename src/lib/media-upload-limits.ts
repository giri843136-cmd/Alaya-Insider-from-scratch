/** One admin media batch may contain up to 500 images. */
export const MAX_MEDIA_UPLOAD_BATCH = 500;
/** Each authenticated user and IP may submit at most one full batch per minute. */
export const MEDIA_UPLOAD_RATE_LIMIT = 500;
export const MEDIA_UPLOAD_RATE_WINDOW_MS = 60_000;
