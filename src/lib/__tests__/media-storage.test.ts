import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateLegacyMedia, resolveMediaStorage } from '@/lib/media-storage';

describe('deployment-persistent media storage', () => {
  let temp: string;

  beforeEach(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-media-'));
  });
  afterEach(() => {
    fs.rmSync(temp, { recursive: true, force: true });
  });

  it('uses an external home data root for an hbuilds deployment', () => {
    const cwd = path.join(temp, 'domains', 'example.com', 'hbuilds', 'current', 'nodejs');
    const home = path.join(temp, 'home');
    fs.mkdirSync(cwd, { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    const resolved = resolveMediaStorage(cwd, {}, home);
    expect(resolved.persistent).toBe(true);
    expect(resolved.dir).toBe(path.join(home, 'alaya-data', 'uploads', 'images'));
    expect(resolved.dir).not.toContain(path.join('hbuilds', 'current'));
  });

  it('keeps local development isolated from the account home', () => {
    const cwd = path.join(temp, 'checkout');
    const home = path.join(temp, 'home');
    fs.mkdirSync(cwd, { recursive: true });
    const resolved = resolveMediaStorage(cwd, {}, home);
    expect(resolved.persistent).toBe(false);
    expect(resolved.dir).toBe(path.join(cwd, 'uploads', 'images'));
  });

  it('copies old uploads without deleting originals and is idempotent', () => {
    const legacy = path.join(temp, 'old', 'uploads', 'images');
    const persistent = path.join(temp, 'new', 'uploads', 'images');
    const marker = path.join(persistent, '.media-migrated-v1.json');
    fs.mkdirSync(legacy, { recursive: true });
    fs.writeFileSync(path.join(legacy, 'photo.webp'), 'image-bytes');
    fs.mkdirSync(persistent, { recursive: true });

    expect(migrateLegacyMedia(legacy, persistent, marker)).toMatchObject({
      copied: 1, skipped: 0, alreadyMigrated: false,
    });
    expect(fs.readFileSync(path.join(persistent, 'photo.webp'), 'utf8')).toBe('image-bytes');
    expect(fs.readFileSync(path.join(legacy, 'photo.webp'), 'utf8')).toBe('image-bytes');
    expect(migrateLegacyMedia(legacy, persistent, marker)).toMatchObject({
      copied: 0, skipped: 0, alreadyMigrated: true,
    });
  });

  it('never overwrites a destination image during migration', () => {
    const legacy = path.join(temp, 'old');
    const persistent = path.join(temp, 'new');
    const marker = path.join(temp, 'marker.json');
    fs.mkdirSync(legacy, { recursive: true });
    fs.mkdirSync(persistent, { recursive: true });
    fs.writeFileSync(path.join(legacy, 'same.jpg'), 'old');
    fs.writeFileSync(path.join(persistent, 'same.jpg'), 'new');

    expect(migrateLegacyMedia(legacy, persistent, marker).skipped).toBe(1);
    expect(fs.readFileSync(path.join(persistent, 'same.jpg'), 'utf8')).toBe('new');
  });
});
