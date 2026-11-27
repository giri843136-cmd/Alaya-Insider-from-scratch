/**
 * Tests must never touch the real account home.
 *
 * The persistent-root resolver treats `$HOME/alaya-data` as a candidate on a
 * deployment layout, so a test that resolves it would create directories — and
 * a snapshot marker — on whatever machine runs the suite, and every later test
 * would then see a "configured" snapshot directory. Pointing HOME at a fresh
 * temporary directory per worker makes the resolver's answer deterministic.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-jest-home-'));
process.env.HOME = sandbox;
process.env.USERPROFILE = sandbox;
