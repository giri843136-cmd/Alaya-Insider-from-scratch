/** @jest-environment jsdom */
import { AdminWriteError } from '@/lib/admin-auth-context';
import { MAX_MEDIA_UPLOAD_BATCH, uploadMediaFiles } from '@/lib/admin-media-upload';

const file = (name: string) => new File(['image'], name, { type: 'image/png' });

describe('media upload queue', () => {
  it('accepts exactly 500 files and rejects 501 before any upload', async () => {
    const files = Array.from({ length: MAX_MEDIA_UPLOAD_BATCH + 1 }, (_, index) => file(`${index}.png`));
    const upload = jest.fn().mockResolvedValue({});
    await expect(uploadMediaFiles(files, () => {}, { upload })).rejects.toThrow('Select at most 500 images per batch.');
    expect(upload).not.toHaveBeenCalled();
    const result = await uploadMediaFiles(files.slice(0, MAX_MEDIA_UPLOAD_BATCH), () => {}, { upload });
    expect(upload).toHaveBeenCalledTimes(500);
    expect(result).toEqual({ uploaded: 500, failures: [] });
  });

  it('uploads each selected file in order and reports progress', async () => {
    const upload = jest.fn().mockResolvedValue({});
    const progress: any[] = [];
    const result = await uploadMediaFiles([file('one.png'), file('two.png')], p => progress.push(p), { upload });
    expect(upload.mock.calls.map(call => call[0].name)).toEqual(['one.png', 'two.png']);
    expect(result).toEqual({ uploaded: 2, failures: [] });
    expect(progress[progress.length - 1]).toMatchObject({ completed: 2, total: 2 });
  });

  it('reports individual failures and continues without retrying ambiguous errors', async () => {
    const upload = jest.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new AdminWriteError(415, 'Unsupported image content.'))
      .mockRejectedValueOnce(new Error('Connection lost'));
    const result = await uploadMediaFiles([file('ok.png'), file('bad.png'), file('uncertain.png')], () => {}, { upload });
    expect(upload).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ uploaded: 1, failures: [
      { name: 'bad.png', message: 'Unsupported image content.' },
      { name: 'uncertain.png', message: 'Connection error; the upload may have been saved. Check the library before retrying.' },
    ] });
  });

  it('waits for the endpoint rate limit and retries only the rejected file', async () => {
    const upload = jest.fn().mockRejectedValueOnce(new AdminWriteError(429, 'Too many uploads. Please wait.')).mockResolvedValueOnce({});
    const wait = jest.fn().mockResolvedValue(undefined);
    const progress: any[] = [];
    const result = await uploadMediaFiles([file('one.png')], p => progress.push(p), { upload, wait });
    expect(wait).toHaveBeenCalledWith(60_000);
    expect(progress).toContainEqual(expect.objectContaining({ waiting: true, completed: 0 }));
    expect(upload).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ uploaded: 1, failures: [] });
  });

  it('stops the queue after repeated rate limiting and reports unattempted files', async () => {
    const upload = jest.fn()
      .mockRejectedValueOnce(new AdminWriteError(429, 'Too many uploads.'))
      .mockRejectedValueOnce(new AdminWriteError(429, 'Too many uploads.'))
      .mockRejectedValueOnce(new AdminWriteError(429, 'Too many uploads.'))
      .mockResolvedValueOnce({});
    const wait = jest.fn().mockResolvedValue(undefined);
    const result = await uploadMediaFiles([file('blocked.png'), file('next.png')], () => {}, { upload, wait });
    expect(wait).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ uploaded: 0, failures: [
      { name: 'blocked.png', message: 'Too many uploads.' },
      { name: 'next.png', message: 'Not attempted because the upload limit was still reached.' },
    ] });
  });
});
