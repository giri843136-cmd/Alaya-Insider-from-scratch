/**
 * GUARD — protection must exist DURING the deploy, before the switch.
 *
 * npm runs `prebuild` before `npm run build`, so on the host this script runs
 * while the OLD build is still serving and its database is still on disk. These
 * tests pin: a consistent copy is made and verified, the source is untouched,
 * the script never fails a build, and it is a no-op off a deployment host.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SCRIPT = path.join(process.cwd(), 'scripts', 'predeploy-backup.mjs');
const Database = require('better-sqlite3');

function site(withDb: boolean) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-predeploy-'));
  const nodejs = path.join(root, 'domains', 's', 'hbuilds', 'current', 'nodejs');
  fs.mkdirSync(path.join(nodejs, 'data'), { recursive: true });
  if (withDb) {
    const db = new Database(path.join(nodejs, 'data', 'alaya.db'));
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a');
    db.close();
  }
  return { root, nodejs, home: fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-home-')) };
}

function run(cwd: string, home: string) {
  return spawnSync(process.execPath, [SCRIPT], { cwd, env: { ...process.env, HOME: home }, encoding: 'utf8' });
}

describe('predeploy backup', () => {
  it('copies the live database out consistently, before the switch, and verifies it', () => {
    const { nodejs, home } = site(true);
    const before = fs.statSync(path.join(nodejs, 'data', 'alaya.db')).mtimeMs;

    const out = run(nodejs, home);
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);

    expect(line.ok).toBe(true);
    expect(line.integrity).toBe('ok');
    expect(line.counts.products).toBe(1);
    const file = fs.readdirSync(path.join(home, 'alaya-data', 'predeploy'))[0];
    expect(file).toMatch(/^predeploy-\d{8}T\d{6}Z\.db$/);

    // The copy is a real database with the genuine product…
    const copy = new Database(path.join(home, 'alaya-data', 'predeploy', file), { readonly: true });
    expect(copy.prepare('SELECT slug FROM products').get().slug).toBe('kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a');
    copy.close();
    // …and the source was not touched.
    expect(fs.statSync(path.join(nodejs, 'data', 'alaya.db')).mtimeMs).toBe(before);
  });

  it('never fails a build: a corrupt source reports the error and exits 0', () => {
    const { nodejs, home } = site(false);
    fs.writeFileSync(path.join(nodejs, 'data', 'alaya.db'), 'corrupt');
    const out = run(nodejs, home);
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/"ok":false/);
    expect(fs.existsSync(path.join(nodejs, 'data', 'alaya.db'))).toBe(true);
  });

  it('is a no-op on a machine that is not a Hostinger deployment', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-home-'));
    const out = run(process.cwd(), home);
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/not a Hostinger deployment/);
    expect(fs.existsSync(path.join(home, 'alaya-data'))).toBe(false);
  });
});
