import { AdminWriteError, writeAdmin } from '@/lib/admin-auth-context';
import { MAX_MEDIA_UPLOAD_BATCH } from '@/lib/media-upload-limits';
export { MAX_MEDIA_UPLOAD_BATCH } from '@/lib/media-upload-limits';
export type MediaUploadFailure = { name: string; message: string };
export type MediaUploadProgress = { completed: number; total: number; current: string; waiting: boolean };
export type MediaUploadResult = { uploaded: number; failures: MediaUploadFailure[] };

/**
 * The existing endpoint validates and stores one image at a time. Queue rather
 * than fan out requests, and respect the endpoint's per-minute limit. A network
 * error is not retried: the server may already have saved the image.
 */
export async function uploadMediaFiles(
  files: File[],
  onProgress: (progress: MediaUploadProgress) => void,
  deps: {
    upload?: (file: File) => Promise<unknown>;
    wait?: (ms: number) => Promise<void>;
  } = {},
): Promise<MediaUploadResult> {
  if (files.length > MAX_MEDIA_UPLOAD_BATCH) {
    throw new RangeError(`Select at most ${MAX_MEDIA_UPLOAD_BATCH} images per batch.`);
  }
  const upload = deps.upload ?? ((file: File) => {
    const body = new FormData();
    body.append('file', file);
    return writeAdmin('/api/admin/upload', { method: 'POST', body });
  });
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const result: MediaUploadResult = { uploaded: 0, failures: [] };

  for (const [index, file] of files.entries()) {
    onProgress({ completed: index, total: files.length, current: file.name, waiting: false });
    try {
      // A 429 is guaranteed not to have saved a file, so it is safe to retry.
      // The upload endpoint returns Retry-After: 60 seconds. Limit retries to
      // avoid an endless queue if the rate limiter or server is unavailable.
      let rateRetries = 0;
      while (true) {
        try {
          await upload(file);
          break;
        } catch (error) {
          if (!(error instanceof AdminWriteError) || error.status !== 429 || rateRetries >= 2) throw error;
          rateRetries += 1;
          onProgress({ completed: index, total: files.length, current: file.name, waiting: true });
          await wait(60_000);
          onProgress({ completed: index, total: files.length, current: file.name, waiting: false });
        }
      }
      result.uploaded += 1;
    } catch (error) {
      const message = error instanceof AdminWriteError ? error.error : 'Connection error; the upload may have been saved. Check the library before retrying.';
      result.failures.push({ name: file.name, message });
      if (error instanceof AdminWriteError && error.status === 429) {
        // Repeated 429s may indicate an unavailable limiter, not merely a full
        // window. Stop rather than waiting minutes for every remaining file.
        for (const remaining of files.slice(index + 1)) {
          result.failures.push({ name: remaining.name, message: 'Not attempted because the upload limit was still reached.' });
        }
        onProgress({ completed: files.length, total: files.length, current: file.name, waiting: false });
        break;
      }
    }
    onProgress({ completed: index + 1, total: files.length, current: file.name, waiting: false });
  }
  return result;
}
