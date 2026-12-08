/** @jest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import AdminMedia from '@/app/admin/media/page';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

jest.mock('@/lib/admin-auth-context', () => {
  const actual = jest.requireActual('@/lib/admin-auth-context');
  return { ...actual, adminFetch: jest.fn(), writeAdmin: jest.fn() };
});
const success = jest.fn();
const errorToast = jest.fn();
jest.mock('@/components/admin/ToastProvider', () => ({
  useToast: () => ({ success, error: errorToast }),
}));

const fetchMock = jest.mocked(adminFetch);
const writeMock = jest.mocked(writeAdmin);
const file = (name: string) => new File(['test'], name, { type: 'image/png' });

describe('admin media upload controls', () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ media: [] }) } as Response);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => { root.render(React.createElement(AdminMedia)); });
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it('selects multiple files, resets the input and reports partial success', async () => {
    writeMock.mockResolvedValueOnce({}).mockRejectedValueOnce(new AdminWriteError(415, 'Unsupported image'));
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    Object.defineProperty(input, 'files', { configurable: true, value: [file('good.png'), file('bad.png')] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(input.value).toBe('');
    expect(writeMock).toHaveBeenCalledTimes(2);
    expect((writeMock.mock.calls[0][1]?.body as FormData).get('file')).toMatchObject({ name: 'good.png' });
    expect(container.textContent).toContain('bad.png: Unsupported image');
    expect(errorToast).toHaveBeenCalledWith('1 uploaded; 1 failed. See details below.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects more than 500 selected or dropped files without uploading, and allows a new selection', async () => {
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.getAttribute('aria-describedby')).toBe('media-upload-instructions');
    expect(container.textContent).toContain('up to 500 files per batch');
    const files = Array.from({ length: 501 }, (_, i) => file(`${i}.png`));
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('You selected 501; none were uploaded.');
    expect(input.value).toBe('');
    expect(writeMock).not.toHaveBeenCalled();
    const zone = Array.from(container.querySelectorAll('div')).find(el => el.textContent?.startsWith('Drag and drop images here'))!;
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    await act(async () => { zone.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(writeMock).not.toHaveBeenCalled();
    writeMock.mockResolvedValueOnce({});
    Object.defineProperty(input, 'files', { configurable: true, value: [file('ok.png')] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role=alert]')).toBeNull();
  });

  it('accepts dropped files and blocks another batch while uploading', async () => {
    let finish!: (result: object) => void;
    writeMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const zone = Array.from(container.querySelectorAll('div')).find(el => el.textContent?.startsWith('Drag and drop images here'))!;
    const drop = (files: File[]) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { files } });
      zone.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    };
    await act(async () => { drop([file('first.png')]); });
    expect((container.querySelector('input[type=file]') as HTMLInputElement).disabled).toBe(true);
    expect(container.textContent).toContain('0 of 1 processed · Uploading: first.png');
    await act(async () => { drop([file('second.png')]); });
    expect(writeMock).toHaveBeenCalledTimes(1);
    await act(async () => { finish({}); });
    expect((container.querySelector('input[type=file]') as HTMLInputElement).disabled).toBe(false);
    expect(success).toHaveBeenCalledWith('1 file uploaded');
  });
});
